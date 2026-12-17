"""Upgrade the application stack to a git ref, or roll back to the previous one."""

from __future__ import annotations

import functools
import json
import os
import shlex
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable
from urllib.parse import urlsplit

from .continuity import Handoff, ROOT
from .agent.install import agent_up
from .check import check_env
from .envfile import load, write_private
from .release_lock import AGENT_JOB_ENV, ReleaseBusy, release_lock
from .stack import Runner, app_compose, bootstrap_secrets, ensure_network

HttpStatus = Callable[[str, str, str], int]
Sleep = Callable[[float], None]
StartAgent = Callable[[Path, Path, Runner], bool]

# Dokploy publishes dumps in reverse order so online_judge marks a complete backup.
DATABASES = ("online_judge", "qjudge_ai")
CORE_SERVICES = {"backend", "ai-service", "qjudge-mcp", "integrity-resident", "celery", "ai-worker", "integrity-reconciler"}
MIGRATIONS = (
    ("backend", ("python", "manage.py", "migrate", "--noinput")),
    ("ai-service", ("sh", "-c", "python -m alembic upgrade head && python -m infrastructure.checkpoints.langgraph_store setup")),
)
# Each exits non-zero when its MIGRATIONS entry would change the database. The upgrade backs up
# only then; a check that cannot run counts as a change.
MIGRATION_CHECKS = (
    ("backend", ("python", "manage.py", "migrate", "--check")),
    ("ai-service", ("sh", "-c", "python -m alembic current --check-heads && python -m infrastructure.checkpoints.langgraph_store check")),
)
# Validate with the new image before stopping the running application.
MODEL_CONFIG_CHECK = ("ai-service", ("python", "-m", "infrastructure.agent.model_config"))
JUDGE_REMOTE = "ghcr.io/quan0715/qjudge/judge"
# One line per upgrade phase on stdout; the host agent reads these to show progress.
STEP_MARKER = "::qjudge-step "
STEPS = ("prepare", "build", "backup", "migrate", "switch", "verify")
KEEP_BACKUPS = 10
KEEP_IMAGES = 3
POSTGRES_TIMEOUT = 120
APP_TIMEOUT = 300
POLL_SECONDS = 5
# Cloudflare's browser integrity check answers urllib's default Python-urllib agent with 403 (error 1010).
USER_AGENT = "qjudge-cli"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def http_status(url: str, host_header: str, proto: str) -> int:
    """Status of url as the reverse proxy would send it; redirects are not followed."""
    request = urllib.request.Request(url, headers={
        "Host": host_header, "X-Forwarded-Proto": proto, "User-Agent": USER_AGENT,
    })
    try:
        with urllib.request.build_opener(_NoRedirect).open(request, timeout=5) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except (urllib.error.URLError, OSError):
        return 0


def _step(name: str) -> None:
    print(f"{STEP_MARKER}{name}", flush=True)


def read_version(deploy_dir: Path) -> dict[str, str]:
    path = deploy_dir / ".version"
    return {k: v for k, v in load(path).items() if v} if path.is_file() else {}


def _write_version(deploy_dir: Path, current: str, previous: str | None) -> None:
    write_private(deploy_dir / ".version", f"current={current}\n" + (f"previous={previous}\n" if previous else ""))


def _version(sha: str) -> str:
    return "sha-" + sha[:12]


def _ps_rows(text: str) -> list[dict]:
    """`compose ps --format json` prints an array or one object per line."""
    text = (text or "").strip()
    try:
        if text.startswith("["):
            return json.loads(text)
        return [json.loads(line) for line in text.splitlines() if line.strip()]
    except ValueError:
        return []


class _Stack:
    def __init__(self, deploy_dir: Path, env_file: Path, run: Runner, sleep: Sleep, http: HttpStatus):
        self.deploy_dir = deploy_dir
        self.repo = deploy_dir.parent
        self.env_file = env_file
        self.env = load(env_file)
        self.run, self.sleep, self.http = run, sleep, http

    def git(self, *args: str) -> subprocess.CompletedProcess:
        return self.run(["git", "-C", str(self.repo), *args], capture_output=True, text=True)

    def head(self) -> str:
        return self.git("rev-parse", "HEAD").stdout.strip()

    def checkout(self, ref: str) -> bool:
        result = self.git("checkout", "--detach", ref)
        if result.returncode != 0:
            print((result.stderr or "").strip() or f"git checkout {ref} failed")
        return result.returncode == 0

    def compose(self, version: str, *args: str, **kwargs) -> subprocess.CompletedProcess:
        command = [*app_compose(self.deploy_dir, self.env_file, self.env), *args]
        return self.run(command, env={**os.environ, "QJUDGE_VERSION": version}, **kwargs)

    def judge_image(self) -> bool:
        image = f"qjudge/judge:{_version(self.head())}"
        if self.run(["docker", "image", "inspect", image], capture_output=True).returncode == 0:
            return True
        source = self.git("rev-parse", "HEAD:backend/judge")
        if source.returncode != 0 or not source.stdout.strip():
            return False
        remote = f"{JUDGE_REMOTE}:source-{source.stdout.strip()}"
        if self.run(["docker", "pull", remote]).returncode == 0:
            return self.run(["docker", "tag", remote, image]).returncode == 0
        judge = self.repo / "backend" / "judge"
        build = ["docker", "build", "--load", "-t", image, "-f", str(judge / "Dockerfile.judge"), str(judge)]
        if self.run(build).returncode != 0:
            return False
        return self.run(["docker", "image", "inspect", image], capture_output=True).returncode == 0

    def healthy(self, version: str, services: tuple[str, ...]) -> bool:
        result = self.compose(version, "ps", "--format", "json", capture_output=True, text=True)
        health: dict[str, set] = {}
        for row in _ps_rows(result.stdout) if result.returncode == 0 else []:
            health.setdefault(row.get("Service"), set()).add(row.get("Health"))
        return all(health.get(service) == {"healthy"} for service in services)

    def app_services_ready(self, version: str) -> bool:
        # Rollback and automatic recovery change the checkout inside this process.
        # Use the target's service definitions, never the set of running containers.
        config = self.compose(version, "config", "--services", capture_output=True, text=True)
        if config.returncode != 0:
            return False
        declared = set(config.stdout.split())
        if not CORE_SERVICES.issubset(declared):
            return False
        required = CORE_SERVICES | {name for name in declared if name.startswith("terminal-")}
        result = self.compose(version, "ps", "--all", "--quiet", *sorted(required),
                              capture_output=True, text=True)
        containers = result.stdout.split() if result.returncode == 0 else []
        if not containers:
            return False
        result = self.run(["docker", "container", "inspect", *containers], capture_output=True, text=True)
        if result.returncode != 0:
            return False
        rows = _ps_rows(result.stdout)
        if len(rows) != len(containers):
            return False
        services = set()
        for row in rows:
            config, state = row.get("Config", {}), row.get("State", {})
            services.add(config.get("Labels", {}).get("com.docker.compose.service"))
            if state.get("Status") != "running":
                return False
            # Inspect the target container, not this CLI version's assumptions:
            # Docker merges image healthchecks and Compose overrides (including NONE).
            check = (config.get("Healthcheck") or {}).get("Test", [])
            has_check = bool(check) and check[0] != "NONE"
            health = state.get("Health") or {}
            if (has_check or health) and health.get("Status") != "healthy":
                return False
        return services == required

    def app_ready(self, version: str) -> bool:
        if not self.app_services_ready(version):
            return False
        override = os.environ.get("QJUDGE_FRONTEND_URL", "").strip()
        if override:
            # An agent in a container cannot reach the host-published port.
            url = f"{override.rstrip('/')}/api/health/"
        else:
            host = self.env.get("FRONTEND_BIND_ADDRESS", "").strip() or "127.0.0.1"
            host = "127.0.0.1" if host in ("0.0.0.0", "::") else f"[{host}]" if ":" in host else host
            url = f"http://{host}:{self.env.get('FRONTEND_PORT', '').strip() or '8080'}/api/health/"
        origin = urlsplit(self.env.get("QJUDGE_PUBLIC_ORIGIN", ""))
        return self.http(url, origin.netloc, origin.scheme or "http") == 200

    def wait(self, check: Callable[[], bool], timeout: int) -> bool:
        waited = 0
        while not check():
            if waited >= timeout:
                return False
            self.sleep(POLL_SECONDS)
            waited += POLL_SECONDS
        return True

    def start(self, version: str, *, report_progress: bool = False) -> bool:
        if self.compose(version, "up", "-d", "--remove-orphans").returncode != 0:
            return False
        if report_progress:
            _step("verify")
        return self.wait(lambda: self.app_ready(version), APP_TIMEOUT)

    def restore(self, sha: str) -> bool:
        version = _version(sha)
        if not (self.checkout(sha) and self.judge_image() and self.start(version)):
            print(f"Recovery failed: {version} is not healthy; inspect service logs")
            return False
        print(f"Restored {version}; services are healthy")
        return True

    def run_once(self, version: str, service: str, command: tuple[str, ...]) -> bool:
        return self.compose(version, "run", "--rm", "--no-deps", service, *command).returncode == 0

    def migrations_pending(self, version: str) -> bool:
        return any(not self.run_once(version, service, command) for service, command in MIGRATION_CHECKS)

    def backup(self, version: str, sha: str) -> Path | None:
        backups = self.deploy_dir / "backups"
        backups.mkdir(mode=0o700, exist_ok=True)
        target = backups / f"{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}-{sha[:12]}"
        target.mkdir(mode=0o700)
        for database in DATABASES:
            descriptor = os.open(target / f"{database}.dump", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "wb") as output:
                result = self.compose(version, "exec", "-T", "postgres", "pg_dump", "-U", "qjudge_admin",
                                      "-d", database, "-Fc", stdout=output)
            if result.returncode != 0:
                shutil.rmtree(target)
                return None
        for old in _backup_dirs(self.deploy_dir)[:-KEEP_BACKUPS]:
            shutil.rmtree(old)
        return target

    def restore_hint(self, backup: Path | None) -> None:
        """How to restore backup; nothing without one, since then the database was not migrated."""
        if backup is None:
            return
        restore = shlex.join([*app_compose(self.deploy_dir, self.env_file, self.env), "exec", "-T", "postgres",
                              "pg_restore", "-U", "qjudge_admin", "--clean", "--dbname"])
        print(f"Database not restored. Backup taken before migrating: {backup}")
        print(f"To restore: {restore} <db> < {backup}/<db>.dump  (db: {', '.join(DATABASES)})")

    def prune_images(self, keep: set[str]) -> None:
        listing = self.run(["docker", "image", "ls", "--format", "{{.Repository}}\t{{.Tag}}\t{{.CreatedAt}}"],
                           capture_output=True, text=True)
        tags: dict[str, list[tuple[str, str]]] = {}
        for line in (listing.stdout or "").splitlines():
            parts = line.split("\t")
            if len(parts) == 3 and parts[0].startswith("qjudge/") and parts[1].startswith("sha-"):
                tags.setdefault(parts[0], []).append((parts[2], parts[1]))
        for repository, items in tags.items():
            for _, tag in sorted(items, reverse=True)[KEEP_IMAGES:]:
                if tag not in keep:
                    self.run(["docker", "image", "rm", f"{repository}:{tag}"], capture_output=True)


def _backup_dirs(deploy_dir: Path) -> list[Path]:
    backups = deploy_dir / "backups"
    return sorted(p for p in backups.iterdir() if p.is_dir()) if backups.is_dir() else []


def _refresh_agent(start_agent: StartAgent, deploy_dir: Path, env_file: Path, run: Runner) -> None:
    """Rebuild the agent on the release just installed; its failure never fails the release."""
    # A job started by the agent runs inside the agent container, and recreating that
    # container would kill the job. The agent restarts itself once the job is done.
    if os.environ.get(AGENT_JOB_ENV) != "1":
        start_agent(deploy_dir, env_file, run)


def _exclusive(command):
    """Run an upgrade or rollback under the host release lock."""
    @functools.wraps(command)
    def locked(deploy_dir: Path, *args, **kwargs) -> int:
        try:
            with release_lock(deploy_dir):
                return command(deploy_dir, *args, **kwargs)
        except ReleaseBusy:
            print("Another upgrade or rollback is running; retry after it completes")
            return 1
    return locked


@_exclusive
def upgrade(
    deploy_dir: Path,
    env_file: Path,
    ref: str,
    run: Runner = subprocess.run,
    sleep: Sleep = time.sleep,
    http_status: HttpStatus = http_status,
    start_agent: StartAgent = agent_up,
) -> int:
    _step("prepare")
    stack = _Stack(deploy_dir, env_file, run, sleep, http_status)
    if stack.git("fetch", "--tags", "--prune", "origin").returncode != 0:
        print("warning: git fetch failed; using local refs")
    recorded = read_version(deploy_dir)
    current = recorded.get("current")
    # CD checks out the target first, so HEAD is not always the deployed release.
    restore = current or stack.head()
    if not stack.checkout(ref):
        return 1
    sha = stack.head()
    version = _version(sha)

    # Only a backup this run took matches its database; an older one for the same sha predates later writes.
    taken: Path | None = None

    def abort(message: str, hint: bool = False) -> int:
        print(message)
        stack.checkout(restore)
        if hint:
            stack.restore_hint(taken)
        return 1

    errors = check_env(stack.env)
    for error in errors:
        print(error)
    if errors:
        return abort(f"{len(errors)} problem(s) in {env_file}")
    bridge = Handoff(stack, version) if deploy_dir == ROOT else None
    if bridge:
        try:
            bridge.preflight()
        except (RuntimeError, OSError, subprocess.SubprocessError) as error:
            return abort(f"Production preflight deferred: {error}")
    _step("build")
    ensure_network(run)
    if not stack.judge_image():
        return abort("judge image unavailable")
    if stack.compose(version, "build").returncode != 0:
        return abort("build failed")
    if not stack.run_once(version, *MODEL_CONFIG_CHECK):
        return abort("deploy/ai/models.yml is invalid; services still run the previous version")
    _step("backup")
    # --no-recreate: only start what is stopped. The agent image's compose and the host's can hash
    # the same config differently, and a plain `up` would then recreate postgres and pgbouncer here
    # and take the site down before the switch. Changes to these services apply at the switch below.
    if (stack.compose(version, "up", "-d", "--no-recreate", "postgres", "pgbouncer", "redis").returncode != 0
            or not stack.wait(lambda: stack.healthy(version, ("postgres",)), POSTGRES_TIMEOUT)):
        return abort("postgres is not healthy")
    if not stack.migrations_pending(version):
        print("No pending migrations; database backup skipped")
    else:
        taken = stack.backup(version, sha)
        if taken is None:
            return abort("database backup failed")
    if bridge:
        try:
            bridge.quiet()
        except (RuntimeError, OSError, subprocess.SubprocessError) as error:
            return abort(f"Production migration deferred: {error}")
    _step("migrate")
    # `up` creates every container before starting any, and integrity-resident bind-mounts
    # files that only the secrets bootstrap writes, so the secrets must exist beforehand.
    if not bootstrap_secrets(deploy_dir, f"qjudge/backend:{version}", run):
        return abort("secrets bootstrap failed; application services still run the previous version", hint=True)
    # postgres, pgbouncer and redis already run; --no-deps keeps the new app services stopped.
    for service, command in MIGRATIONS:
        if not stack.run_once(version, service, command):
            return abort(f"{service} migrations failed; application services still run the previous version",
                         hint=True)

    _step("switch")
    protected = set()
    if bridge:
        try:
            bridge.deploy(lambda: _step("verify"))
            protected = bridge.protected_tags()
        except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
            print(f"Production handoff stopped: {error}. Inspect ingress and switch journal before retry.")
            stack.restore_hint(taken)
            return 1
    elif not stack.start(version, report_progress=True):
        print(f"{version} is not healthy")
        if current:
            stack.restore(current)
        else:
            stack.checkout(restore)
        stack.restore_hint(taken)
        return 1
    previous = current if current != sha else recorded.get("previous")
    _write_version(deploy_dir, sha, previous)
    stack.prune_images(protected | {version} | ({_version(previous)} if previous else set()))
    print(f"Upgraded to {version}")
    _refresh_agent(start_agent, deploy_dir, env_file, run)
    return 0


@_exclusive
def rollback(
    deploy_dir: Path,
    env_file: Path,
    run: Runner = subprocess.run,
    sleep: Sleep = time.sleep,
    http_status: HttpStatus = http_status,
    start_agent: StartAgent = agent_up,
) -> int:
    recorded = read_version(deploy_dir)
    previous = recorded.get("previous")
    if not previous:
        print(f"{deploy_dir / '.version'}: no previous version to roll back to")
        return 1
    stack = _Stack(deploy_dir, env_file, run, sleep, http_status)
    if not stack.checkout(previous):
        return 1
    version = _version(previous)
    if not stack.judge_image():
        stack.checkout(recorded["current"])
        return 1
    if deploy_dir == ROOT:
        try:
            bridge = Handoff(stack, version)
            bridge.preflight()
            bridge.deploy(lambda: _step("verify"))
        except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
            print(f"Production rollback stopped: {error}. Inspect ingress and switch journal before retry.")
            return 1
    elif not stack.start(version):
        current = recorded["current"]
        print(f"{version} is not healthy; starting {_version(current)} again")
        stack.restore(current)
        return 1
    _write_version(deploy_dir, previous, recorded.get("current"))
    print(f"Rolled back to {version}")
    # The release left behind migrated only if its upgrade backed up first.
    left = [path for path in _backup_dirs(deploy_dir) if path.name.endswith("-" + recorded["current"][:12])]
    stack.restore_hint(left[-1] if left else None)
    _refresh_agent(start_agent, deploy_dir, env_file, run)
    return 0


def site_ready(
    deploy_dir: Path,
    env_file: Path,
    run: Runner = subprocess.run,
    http_status: HttpStatus = http_status,
) -> bool:
    """Whether the recorded release is running and answering its health check."""
    current = read_version(deploy_dir).get("current")
    if not current:
        return False
    return _Stack(deploy_dir, env_file, run, time.sleep, http_status).app_ready(_version(current))
