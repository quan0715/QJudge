"""Blue/green bridge for the managed Edu Compose host (under the release lock)."""

from __future__ import annotations

import copy
import json
import re
import subprocess
from pathlib import Path

from .envfile import write_private

ROOT = Path("/srv/qjudge-app/deploy")
PROJECT = "qjudge-app"
EDGE = PROJECT + "-frontend-1"
WEB = PROJECT + "-web"
GREEN_API = "edu-green-api"
GREEN = "edu-green"
BLUE = "edu-blue"
ORIGIN = "https://q-judge.com"

# An untimed coding contest open for over a week without monitoring is practice.
# One with a recent unfinished start still counts as an exam.
LAB = """SELECT c.id FROM contests c WHERE c.status='published' AND c.contest_type='coding'
 AND c.start_time < now()-interval '7 days' AND c.end_time>now()
 AND c.individual_duration_minutes IS NULL AND NOT c.cheat_detection_enabled
 AND NOT EXISTS (SELECT 1 FROM contest_participants p WHERE p.contest_id=c.id
    AND p.started_at > now()-interval '8 hours' AND p.exam_status <> 'submitted')"""

LABS = f"""
BEGIN READ ONLY;
SET LOCAL statement_timeout='4s';
{LAB};
ROLLBACK;
"""

# A submitted browser tab can keep polling after a fixed exam ends.
# An open attempt (even a paused or locked one) prevents this exception.
CLOSED_EXAMS = """
BEGIN READ ONLY;
SET LOCAL statement_timeout='4s';
SELECT c.id FROM contests c WHERE c.status='published'
 AND c.individual_duration_minutes IS NULL AND c.end_time < now()
 AND NOT EXISTS (SELECT 1 FROM contest_participants p WHERE p.contest_id=c.id
    AND p.exam_status IN ('in_progress','paused','locked'));
ROLLBACK;
"""

# Never print student data. Long-running open labs can have stale in_progress
# registrations for weeks. Also check recent saves, submissions and monitoring.
# Unjudged work blocks even in a lab: a worker killed mid-run never retries it.
ACTIVITY = f"""
BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
SELECT CASE WHEN
 EXISTS (SELECT 1 FROM contests WHERE status='published'
    AND start_time BETWEEN now() AND now()+interval '20 minutes')
 OR EXISTS (SELECT 1 FROM contest_participants p JOIN contests c ON c.id=p.contest_id
    WHERE p.exam_status IN ('in_progress','paused','locked')
    AND (p.started_at >= now()-interval '8 hours'
      OR (c.individual_duration_minutes IS NOT NULL AND
          p.started_at + c.individual_duration_minutes * interval '1 minute' > now())
      OR (c.cheat_detection_enabled AND c.end_time>now())))
 OR EXISTS (SELECT 1 FROM contests_integritybatchadmission
    WHERE first_received_at>now()-interval '15 minutes')
 OR EXISTS (SELECT 1 FROM contests_integrityuploadgrant
    WHERE completed_at IS NULL AND revoked_at IS NULL AND accept_until>now())
 OR EXISTS (SELECT 1 FROM exam_answers WHERE updated_at>now()-interval '15 minutes')
 OR EXISTS (SELECT 1 FROM submissions WHERE contest_id IS NOT NULL
    AND (status IN ('pending','judging') OR (created_at>now()-interval '15 minutes'
      AND contest_id NOT IN ({LAB}))))
 OR EXISTS (SELECT 1 FROM contest_activities WHERE created_at>now()-interval '15 minutes'
    AND action_type IN ('start_exam','resume_exam','submit_code','end_exam','auto_submit')
    AND contest_id NOT IN ({LAB}))
 THEN 'HOLD' ELSE 'IDLE' END;
ROLLBACK;
"""

# The original tunnel destination and its loopback binding remain unchanged.
# Storage and LiveKit stay on the outer proxy, including long WebSocket sessions.
ROUTER = """
# QJudge managed ingress
server {
    listen 80;
    server_name _;
    resolver 127.0.0.11 valid=2s ipv6=off;
    include /etc/nginx/qjudge-addons.conf;
    location / {
        set $target http://@SLOT@:80;
        proxy_pass $target;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $qjudge_forwarded_proto;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_request_buffering off;
        client_max_body_size 12m;
        proxy_read_timeout 300s;
        add_header X-QJudge-Slot @SLOT@ always;
    }
}
"""

RELOAD = """
set -eu
cd /etc/nginx/conf.d
if [ ! -f default.pre-continuity ]; then cp default.conf default.pre-continuity; fi
cp default.conf default.before-switch
cat > default.candidate
mv default.candidate default.conf
if ! nginx -t || ! nginx -s reload; then
    mv default.before-switch default.conf
    exit 1
fi
"""

# Internal-only probe runs in a web API container. Check the actual route and
# the SPA entry chunk as well as database readiness. No admin cookie required.
PROBE = """
import json, re, sys
from urllib.request import Request, urlopen
host, slot, public_host = sys.argv[1:]
def get(uri):
    request = Request('http://' + host + uri, headers={
        'Host': public_host, 'X-Forwarded-Proto': 'https'})
    with urlopen(request, timeout=4) as response:
        if response.status != 200 or (slot and response.headers.get('X-QJudge-Slot') != slot):
            raise RuntimeError('wrong route')
        return response.read()
body = json.loads(get('/api/health/'))
if body.get('status') != 'ok' or body.get('db') is not True:
    raise RuntimeError('database unavailable')
asset = re.search(r'(/assets/main-[\\w-]+[.]js)', get('/login').decode())
if not asset or len(get(asset[1])) < 1000:
    raise RuntimeError('missing entry chunk')
print('READY')
"""


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def web_spec(app, version):
    """Never copy blue DNS aliases, host ports, build contexts or workers."""
    services, volumes = {}, {}
    for name, source in ((GREEN_API, "backend"), (GREEN, "frontend"), (BLUE, "frontend")):
        service = copy.deepcopy(app["services"][source])
        require(service["image"] == f"qjudge/{source}:{version}", "unexpected candidate image")
        for key in ("build", "depends_on", "networks", "ports", "labels", "container_name"):
            service.pop(key, None)
        service.update(networks=["default"], pull_policy="never", restart="always")
        mounts = []
        for mount in service["volumes"]:
            key = mount["source"]
            if mount["type"] == "volume":
                if key == "static_volume":
                    continue  # collectstatic into green's private filesystem
                require(key in {"media_volume", "judge_tmp", "frontend_asset_history"}, "unexpected mount")
                actual = app["volumes"][key]["name"]
                require(actual == PROJECT + "_" + key, "unexpected shared volume")
                volumes[key] = dict(name=actual, external=True)
            else:
                require(mount["type"] == "bind" and mount.get("read_only")
                        and mount["target"] == "/run-secrets", "unexpected bind")
            mounts.append(mount)
        service["volumes"] = mounts
        if source == "frontend":
            require(not service.get("entrypoint") and not service.get("command"), "review frontend startup")
            if name == GREEN:
                service["command"] = [
                    "sh", "-ec",
                    "sed -i 's|http://backend:8000|http://edu-green-api:8000|g' /etc/nginx/conf.d/default.conf; "
                    "grep -q 'http://edu-green-api:8000' /etc/nginx/conf.d/default.conf; "
                    "exec /docker-entrypoint.sh nginx -g 'daemon off;'",
                ]
        else:
            service["healthcheck"].update(interval="5s", start_period="10s")
        services[name] = service
    return dict(services=services, volumes=volumes,
                networks={"default": dict(name="qjudge", external=True)})


def container(name):
    return f"{WEB}-{name}-1"


def idle_sockets(table):
    return not any(len(fields) > 3 and fields[1].endswith((":0050", ":1F40"))
                   and fields[3] == "01" for fields in map(str.split, table.splitlines()))


def contest_traffic(traffic):
    """IDs of contests with recent exam, submission or problem requests."""
    return set(re.findall(r"/api/v1/contests/([^/ ]+)/(?:exam|submissions|problems)(?=[/? ])", traffic))


class Handoff:
    def __init__(self, stack, version):
        self.stack = stack
        self.version = version
        self.state = stack.deploy_dir / ".agent" / "production-switch"
        self.spec = None

    def docker(self, *args, data=None, timeout=30):
        result = self.stack.run(["docker", *args], input=data, capture_output=True,
                                text=True, timeout=timeout)
        # Never include command output, interpolated Compose config or env in logs.
        require(result.returncode == 0, "failed: docker " + " ".join(args[:3]))
        return result.stdout.strip()

    def query(self, sql):
        return self.docker("exec", "-i", PROJECT + "-postgres-1", "psql", "-XqAt",
                           "-v", "ON_ERROR_STOP=1", "-U", "qjudge_admin", "-d", "online_judge", data=sql)

    def quiet(self):
        result = self.query(ACTIVITY)
        require(result == "IDLE", "exam activity or unavailable safety check; deployment deferred")
        traffic = self.docker("logs", "--since", "3m", EDGE)
        active = contest_traffic(traffic)
        if active:
            protected = active.difference(self.query(LABS).splitlines())
            if protected:
                # Remove only a successful runtime read in the request field.
                # Any other request for the same contest must still block.
                remaining = re.sub(
                    r'(?m)(?:^|\] )"GET /api/v1/contests/[a-f0-9-]{36}/exam/runtime-state/ HTTP/[0-9.]+" 200 ',
                    " ", traffic, count=0,
                )
                require(protected.isdisjoint(contest_traffic(remaining))
                        and protected.issubset(self.query(CLOSED_EXAMS).splitlines()),
                        "recent exam traffic; deployment deferred")
        print("Production exam guard: idle", flush=True)

    def preflight(self):
        env = self.stack.env
        require(env.get("QJUDGE_PUBLIC_ORIGIN", "").rstrip("/") in (ORIGIN, "https://edu.q-judge.com")
                and env.get("COMPOSE_PROJECT_NAME") == PROJECT, "unexpected production site")
        self.quiet()
        if self.state.exists():
            require(self.state.read_text().strip() == self.version + " green",
                    "previous production handoff needs recovery")
            self.probe("frontend", GREEN, container(GREEN_API))
            return
        self.probe("frontend")
        self.retire()

    def probe(self, host, slot="", source=PROJECT + "-backend-1"):
        def ready():
            try:
                return self.docker("exec", "-i", source, "python", "-", host, slot,
                                   self.stack.env["QJUDGE_PUBLIC_ORIGIN"].rstrip("/").split("://")[1],
                                   data=PROBE, timeout=15) == "READY"
            except (RuntimeError, subprocess.TimeoutExpired):
                return False
        require(self.stack.wait(ready, 25), f"{host} did not pass API, database and asset checks")

    def up(self, *names):
        # Compose interpolates stdin a second time. Preserve literal dollars in credentials.
        self.docker("compose", "-p", WEB, "-f", "-", "up", "-d", "--no-build", "--no-deps",
                    "--wait", "--wait-timeout", "100", *names,
                    data=json.dumps(self.spec).replace("$", "$$"), timeout=130)
        for name in names:
            image = self.spec["services"][name]["image"]
            expected = self.docker("image", "inspect", "-f", "{{.Id}}", image)
            actual = self.docker("inspect", "-f", "{{.Image}}", container(name))
            require(expected == actual, "candidate image mismatch")

    def route(self, slot):
        require(slot in (GREEN, BLUE), "unknown route")
        self.docker("exec", "-i", EDGE, "sh", "-ec", RELOAD, data=ROUTER.replace("@SLOT@", slot))
        self.probe("frontend", slot, container(GREEN_API))
        print(f"Production ingress verified: {slot}", flush=True)

    def drained(self, name):
        return idle_sockets(self.docker("exec", name, "cat", "/proc/net/tcp", "/proc/net/tcp6"))

    def retire(self):
        # Never take down a project or remove a volume. Only our own drained green pair.
        rows = []
        for service in (GREEN, GREEN_API):
            ids = self.docker("ps", "-aq", "--no-trunc", "--filter", "label=com.docker.compose.project=" + WEB,
                              "--filter", "label=com.docker.compose.service=" + service).split()
            if not ids:
                continue
            require(len(ids) == 1, "unexpected green replicas")
            row = json.loads(self.docker("inspect", ids[0]))[0]
            require(row["Name"] == "/" + container(service) and not row["HostConfig"]["AutoRemove"],
                    "unexpected temporary container")
            rows.append(row)
        if not rows:
            return
        config = self.docker("exec", EDGE, "cat", "/etc/nginx/conf.d/default.conf")
        require("http://edu-green:80" not in config, "green is serving")
        self.probe("frontend", BLUE if "http://edu-blue:80" in config else "")
        require(self.stack.wait(lambda: "shutting down" not in self.docker("exec", EDGE, "ps"), 90),
                "ingress still draining")
        for row in rows:
            if row["State"]["Running"]:
                require(self.stack.wait(lambda: self.drained(row["Id"]), 90), "green still draining")
        for row in rows:
            if row["State"]["Running"]:
                self.docker("stop", "--time", "25", row["Id"], timeout=35)
            self.docker("rm", row["Id"])
        print("Retired drained green pair", flush=True)

    def mark(self, phase):
        self.state.parent.mkdir(exist_ok=True, mode=0o700)
        write_private(self.state, f"{self.version} {phase}\n")

    def deploy(self, progress):
        rendered = self.stack.compose(self.version, "config", "--format", "json",
                                      text=True, capture_output=True)
        require(rendered.returncode == 0, "could not render production services")
        app = json.loads(rendered.stdout)
        self.spec = web_spec(app, self.version)
        self.quiet()
        if self.state.exists():
            self.probe("frontend", GREEN, container(GREEN_API))
            self.complete(app, progress)
            return
        original = self.docker("exec", EDGE, "cat", "/etc/nginx/conf.d/default.conf")
        require("http://backend:8000" in original or "http://edu-blue:80" in original,
                "unexpected ingress; inspect before switching")
        self.up(GREEN_API, GREEN)
        self.probe(GREEN, source=container(GREEN_API))
        print("Green ready on private network", flush=True)
        self.quiet()
        self.mark("preview")
        try:
            self.route(GREEN)
            # The initial blue is the gateway itself. Old workers keep their
            # configuration until their last in-flight request has finished.
            self.stack.sleep(10)
            self.probe("frontend", GREEN, container(GREEN_API))
            require(self.stack.wait(lambda: "shutting down" not in
                                    self.docker("exec", EDGE, "ps"), 90), "old requests still draining")
            self.quiet()
        except Exception:
            self.docker("exec", "-i", EDGE, "sh", "-ec", RELOAD, data=original + "\n")
            self.probe("frontend", BLUE if "http://edu-blue:80" in original else "")
            self.state.unlink()
            raise

        # From here a failed switch must KEEP green online. The legacy automatic
        # restore would destroy the only healthy ingress. Retry this exact version.
        self.mark("green")
        self.complete(app, progress)

    def complete(self, app, progress):
        # Do not rotate the original image's stale assets on an ingress restart.
        # Asset history is owned by the two versioned frontends, started in order.
        self.docker("exec", EDGE, "chmod", "-x", "/docker-entrypoint.d/40-qjudge-assets.sh")
        self.quiet()
        services = ["backend"]
        # Preserve healthy unchanged non-web services, especially the sole
        # monitoring writer. Compare against their actual deployed source tags.
        for name, paths in (
            ("integrity-resident", ["integrity-service"]),
            ("ai-service", ["ai-service"]), ("ai-worker", ["ai-service"]),
            ("qjudge-mcp", ["mcp-server"]), ("celery", ["backend"]),
            ("terminal-runner", ["backend"]), ("terminal-worker", ["backend"]),
            ("integrity-reconciler", ["backend"]),
        ):
            live = json.loads(self.docker("inspect", PROJECT + "-" + name + "-1"))[0]["Config"]
            tag = live["Image"]
            environment = dict(value.split("=", 1) for value in live["Env"])
            matches = all(key == "DOCKER_IMAGE_JUDGE" or environment.get(key) == value
                          for key, value in app["services"][name].get("environment", {}).items())
            revision = tag.partition(":sha-")[2]
            if not (matches and len(revision) == 12 and all(c in "0123456789abcdef" for c in revision)
                    and self.stack.git("diff", "--quiet", revision, self.version[4:], "--",
                                       *paths, "deploy/compose.yml", "deploy/compose.build.yml").returncode == 0
                    and self.stack.healthy(self.version, (name,))):
                services.append(name)
        print("Updating application services: " + ", ".join(services), flush=True)
        self.quiet()
        # The judge worker needs longer than Docker's 10 seconds to finish a submission.
        require(self.stack.compose(self.version, "up", "-d", "--no-deps", "--timeout", "60",
                                   *services).returncode == 0,
                "application replacement failed; keeping green")
        require(self.stack.wait(lambda: self.stack.app_services_ready(self.version), 300),
                "application services not ready; keeping green")
        self.up(BLUE)
        self.probe(BLUE)
        progress()
        try:
            self.route(BLUE)
            require(self.stack.app_ready(self.version), "blue failed host readiness")
        except Exception:
            self.route(GREEN)
            raise
        self.state.unlink()
        try:
            self.retire()
        except (RuntimeError, subprocess.SubprocessError):
            print("Green retained for draining; next preflight will retry", flush=True)

    def protected_tags(self):
        images = self.docker("ps", "-a", "--filter", "label=com.docker.compose.project=" + PROJECT,
                             "--format", "{{.Image}}").splitlines()
        return {image.partition(":")[2] for image in images if image.startswith("qjudge/")}
