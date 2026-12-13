"""No network, Redis, DB or application secrets. Only this runner controls Docker."""
import base64
import logging
import os
import socketserver
import threading
from pathlib import Path

from django.conf import settings

from .io_judge import _COMPILE_MEMORY_MB, _LANG_SPECS, load_seccomp
from .terminal import TerminalJudge, WALL_SECONDS
from .terminal_protocol import MAX_CODE, MAX_SESSIONS, SOCKET_PATH, receive, send

logger = logging.getLogger(__name__)


class SocketChannel:
    def __init__(self, stream):
        self.stream = stream

    def active(self):
        send(self.stream, ["active", None])
        return receive(self.stream, 16) is True

    def running(self):
        send(self.stream, ["running", None])

    def write(self, chunk):
        send(self.stream, ["output", base64.b64encode(chunk).decode()])

    def read(self):
        send(self.stream, ["read", None])
        line = receive(self.stream, 8192)
        if line is None:
            return None
        if (not isinstance(line, str) or not line.endswith("\n") or len(line.encode()) > 4096
                or any(ord(ch) < 32 or ord(ch) == 127 for ch in line[:-1])):
            raise ValueError("Invalid terminal input")
        return line.encode()


def execute(stream):
    # Positional data only. No caller-supplied commands, flags, images, paths or mounts.
    language, code, cpu_ms, memory_mb = receive(stream, MAX_CODE * 6 + 256)
    if (language not in _LANG_SPECS or not isinstance(code, str) or not 0 < len(code) <= MAX_CODE
            or type(cpu_ms) is not int or cpu_ms <= 0 or type(memory_mb) is not int or memory_mb <= 0):
        raise ValueError("Invalid terminal request")
    channel = SocketChannel(stream)
    with TerminalJudge(language) as judge:
        status = judge.interact(code, min(cpu_ms, WALL_SECONDS * 1000),
                                min(memory_mb, _COMPILE_MEMORY_MB), channel)
        stats = judge.usage()
    send(stream, ["done", [status, stats]])


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        self.request.settimeout(4)
        with self.request.makefile("rwb") as stream:
            try:
                execute(stream)
            except (ConnectionError, TimeoutError):
                logger.warning("Terminal client disconnected")
            except Exception as exc:
                # Never persist the submitted code or terminal contents.
                logger.error("Terminal runner failed: %s", type(exc).__name__)
                send(stream, ["done", ["SE", {}]])


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    # Bound the privileged side independently of admission in Redis.
    slots = threading.BoundedSemaphore(MAX_SESSIONS)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


if __name__ == "__main__":
    load_seccomp(settings.DOCKER_SECCOMP_PROFILE, required=True)
    Path(SOCKET_PATH).unlink(missing_ok=True)
    with Server(SOCKET_PATH, Handler) as server:
        os.chmod(SOCKET_PATH, 0o660)
        server.serve_forever()
