"""One interactive program per disposable judge container. No shell or test cases."""
import json
import logging
import select
import time
from contextlib import closing, suppress
from threading import Event, Thread

from .io_judge import IOJudge, _COMPILE_MEMORY_MB, _COMPILE_TIMEOUT_SECONDS, _RUNNER

WALL_SECONDS = 120
OUTPUT_BYTES = 65536


class TerminalJudge(IOJudge):
    def usage(self):
        if self._container is None:
            return {}
        try:
            sample = self._container.stats(stream=False, one_shot=True)
            nanos = sample.get("cpu_stats", {}).get("cpu_usage", {}).get("total_usage")
            return {"cpu_ms": nanos // 1_000_000 if nanos is not None else None,
                    "peak_bytes": sample.get("memory_stats", {}).get("max_usage")}
        except Exception:
            logging.getLogger(__name__).warning("Terminal resource sample unavailable")
            return {}

    def _compile(self, code, time_limit, memory_limit, channel):
        # Reading the compiler's output can block. A separate watcher interrupts
        # the container on cancellation, lease loss or worker disconnect.
        done, cancelled = Event(), Event()

        def watch():
            while not done.wait(0.25):
                try:
                    if channel.active():
                        continue
                except Exception:
                    pass  # Losing contact with the worker revokes the lease.
                cancelled.set()
                with suppress(Exception):
                    self._container.kill()
                return

        watcher = Thread(target=watch, daemon=True)
        watcher.start()
        try:
            build, = self._records(code, (), time_limit, memory_limit)
        except Exception:
            if not cancelled.is_set():
                raise
            return None
        finally:
            done.set()
            watcher.join()
        return None if cancelled.is_set() else build

    def interact(self, code, time_limit, memory_limit, channel):
        """Compile once, then bridge the running program's PTY to a bounded line queue."""
        if not channel.active():
            return "stopped"
        self._ensure_docker_client()
        self._container = self._start_container(
            _COMPILE_MEMORY_MB, interactive=True, lifetime=_COMPILE_TIMEOUT_SECONDS + WALL_SECONDS + 20,
        )
        build = self._compile(code, time_limit, memory_limit, channel)
        if build is None:
            return "stopped"
        if build["exit"] or build["timeout"]:
            channel.write(self._compile_error(build)["error"].encode())
            return "CE"
        if not channel.active():
            return "stopped"

        config = {
            "interactive": True, "seconds": WALL_SECONDS, "time_limit": time_limit,
            "run": [part.format(mem=memory_limit) for part in self._spec.run_cmd],
        }
        api = self._client.api
        exec_id = api.exec_create(
            self._container.id, ["python3", "-I", "-S", "-c", _RUNNER, json.dumps(config)],
            stdin=True, tty=True, user="0", workdir="/tmp",
        )["Id"]
        with closing(api.exec_start(exec_id, tty=True, socket=True)) as stream:
            sock = getattr(stream, "_sock", stream)
            sock.settimeout(2)
            channel.running()
            remaining = OUTPUT_BYTES
            deadline = time.monotonic() + WALL_SECONDS + 2
            while time.monotonic() < deadline:
                if not channel.active():
                    return "stopped"
                if select.select([sock], [], [], 0.1)[0]:
                    chunk = sock.recv(8192)
                    if not chunk:
                        break
                    channel.write(chunk[:remaining])
                    remaining -= len(chunk)
                    if remaining < 0:
                        return "OLE"
                line = channel.read()
                if line is not None:
                    sock.sendall(line)
            else:
                return "TLE"
        for _ in range(10):
            result = api.exec_inspect(exec_id)
            if not result["Running"]:
                return {0: "finished", 124: "TLE"}.get(result["ExitCode"], "RE")
            time.sleep(0.05)
        return "SE"
