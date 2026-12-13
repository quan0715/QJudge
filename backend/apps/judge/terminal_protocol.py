"""Private Unix stream between the unprivileged queue worker and the local runner."""
import base64
import json
import socket

SOCKET_PATH = "/run/terminal/judge.sock"
MAX_SESSIONS = 4
MAX_CODE = 131072


def send(stream, obj):
    stream.write(json.dumps(obj, ensure_ascii=False).encode() + b"\n")
    stream.flush()


def receive(stream, limit=32768):
    frame = stream.readline(limit + 1)
    if not frame.endswith(b"\n") or len(frame) > limit:
        raise ConnectionError("Missing or oversized terminal message")
    return json.loads(frame)


def run_in_sandbox(channel, language, code, time_limit, memory_limit):
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(15)
        sock.connect(SOCKET_PATH)
        with sock.makefile("rwb") as stream:
            send(stream, [language, code, time_limit, memory_limit])
            while True:
                event, data = receive(stream)
                if event == "done":
                    return data
                if event == "active":
                    send(stream, channel.active())
                elif event == "running":
                    channel.running()
                elif event == "output":
                    channel.write(base64.b64decode(data, validate=True))
                elif event == "read":
                    line = channel.read()
                    send(stream, line.decode() if line is not None else None)
                else:
                    raise ConnectionError("Unexpected terminal event")
