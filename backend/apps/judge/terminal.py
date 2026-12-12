"""One interactive program per disposable judge container. No shell or test cases."""
import json
import select
import time
from contextlib import closing

from .io_judge import IOJudge, _COMPILE_MEMORY_MB, _COMPILE_TIMEOUT_SECONDS, _RUNNER

WALL_SECONDS = 120
OUTPUT_BYTES = 65536


class TerminalJudge(IOJudge):
    def interact(self, code, time_limit, memory_limit, channel):
        """Compile once, then bridge the running program's PTY to a bounded line queue."""
        self._ensure_docker_client()
        self._container = self._start_container(
            _COMPILE_MEMORY_MB, lifetime=_COMPILE_TIMEOUT_SECONDS + WALL_SECONDS + 20,
        )
        # Exhaust the build stream so the problem memory limit is in effect before exec.
        build, = self._records(code, (), time_limit, memory_limit)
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
