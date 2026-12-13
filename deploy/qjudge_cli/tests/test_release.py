import io
import json
import os
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from qjudge_cli.release import (
    CORE_SERVICES, STEP_MARKER, STEPS, _ps_rows, http_status, read_version, rollback, site_ready, upgrade,
)
from qjudge_cli.release_lock import AGENT_JOB_ENV, RELEASE_LOCK_HELD_ENV, release_lock, release_locked
from qjudge_cli.tests.test_check import VALID

APP_SERVICES = sorted(CORE_SERVICES | {"terminal-worker", "terminal-runner"})
OLD = "a" * 40
NEW = "b" * 40


def no_agent(*args):
    """Keep results independent of whether the machine running the tests has a docker socket."""
    return True


def app_containers(healthy=True, legacy=False):
    containers = []
    for service in APP_SERVICES:
        container = {
            "Id": f"container-{service}",
            "Config": {"Labels": {"com.docker.compose.service": service},
                       "Healthcheck": {"Test": ["CMD", "check-readiness"]}},
            "State": {"Status": "running", "Health": {"Status": "healthy" if healthy else "unhealthy"}},
        }
        if legacy and service in ("celery", "ai-worker", "integrity-reconciler"):
            container["Config"].pop("Healthcheck")
            container["State"].pop("Health")
            if service == "ai-worker":
                container["Config"]["Healthcheck"] = {"Test": ["NONE"]}
        containers.append(container)
    return containers


class FakeHost:
    """Answers docker/git commands; fail_on marks a command substring to fail."""

    def __init__(self, head=OLD, fail_on=(), healthy=True, images="", containers_by_ref=None, pending=True):
        self.head = head
        self.fail_on = fail_on
        self.pending = pending
        self.healthy = healthy
        self.images = images
        self.calls = []
        self.containers_by_ref = containers_by_ref or {}
        self.services_by_ref = {}

    def containers(self):
        return self.containers_by_ref.get(self.head, app_containers(self.healthy))

    def __call__(self, args, **kwargs):
        self.calls.append((list(args), (kwargs.get("env") or {}).get("QJUDGE_VERSION")))
        joined = " ".join(args)
        code, out = 0, ""
        if any(part in joined for part in self.fail_on):
            code = 1
        elif "migrate --check" in joined or "--check-heads" in joined:
            code = 1 if self.pending else 0
        elif args[:2] == ["git", "-C"] and "checkout" in args:
            self.head = NEW if args[-1] == "v2" else args[-1]
        elif args[:2] == ["git", "-C"] and "rev-parse" in args:
            out = self.head + "\n"
        elif args[-2:] == ["config", "--services"]:
            out = "\n".join(self.services_by_ref.get(self.head, APP_SERVICES))
        elif "ps" in args and "--quiet" in args:
            out = "\n".join(container["Id"] for container in self.containers())
        elif args[:3] == ["docker", "container", "inspect"]:
            out = json.dumps([container for container in self.containers() if container["Id"] in args[3:]])
        elif "ps" in args and "--format" in args:
            rows = [{"Service": "postgres", "Health": "healthy" if self.healthy else "unhealthy"}]
            rows += [{"Service": c["Config"]["Labels"]["com.docker.compose.service"],
                      "State": c["State"]["Status"], "Health": c["State"].get("Health", {}).get("Status", "")}
                     for c in self.containers()]
            out = "\n".join(json.dumps(row) for row in rows)
        elif "pg_dump" in args:
            kwargs["stdout"].write(b"dump")
        elif args[:3] == ["docker", "image", "ls"]:
            out = self.images
        return type("Result", (), {"returncode": code, "stdout": out, "stderr": ""})()

    def commands(self):
        return [" ".join(args) for args, _ in self.calls]


class JudgeBuildHost(FakeHost):
    """Model a Buildx container driver whose output needs an explicit load."""

    def __init__(self, *, build_succeeds=True, load_succeeds=True):
        super().__init__()
        self.build_succeeds = build_succeeds
        self.load_succeeds = load_succeeds
        self.judge_loaded = False

    def __call__(self, args, **kwargs):
        result = super().__call__(args, **kwargs)
        if args[:3] == ["docker", "image", "inspect"]:
            result.returncode = 0 if self.judge_loaded else 1
        elif args[:2] == ["docker", "pull"]:
            result.returncode = 1  # Source-tagged image is not published yet.
        elif args[:2] == ["docker", "build"]:
            result.returncode = 0 if self.build_succeeds else 1
            self.judge_loaded = self.build_succeeds and self.load_succeeds and "--load" in args
        return result


class ReleaseTests(unittest.TestCase):
    def test_upgrade_loads_fallback_judge_image_before_starting_services(self):
        host = JudgeBuildHost()
        self.assertEqual(self._upgrade(host), 0)
        self.assertTrue(host.judge_loaded)
        commands = host.commands()
        build = next(i for i, command in enumerate(commands) if command.startswith("docker build "))
        inspect = next(i for i, command in enumerate(commands)
                       if i > build and command == "docker image inspect qjudge/judge:sha-" + NEW[:12])
        start = next(i for i, command in enumerate(commands) if "up -d --no-recreate postgres" in command)
        self.assertLess(inspect, start)

    def test_upgrade_aborts_when_fallback_build_fails_or_image_is_missing(self):
        for settings in ({"build_succeeds": False}, {"load_succeeds": False}):
            with self.subTest(**settings):
                host = JudgeBuildHost(**settings)
                self.assertEqual(self._upgrade(host), 1)
                self.assertEqual(host.head, OLD)
                self.assertFalse(any(" up " in command for command in host.commands()))
                self.assertFalse(any("migrate" in command for command in host.commands()))
                self.assertFalse((self.deploy / ".version").exists())

    def test_invalid_model_config_aborts_before_stopping_anything(self):
        host = FakeHost(fail_on=("infrastructure.agent.model_config",))
        self.assertEqual(self._upgrade(host), 1)
        self.assertEqual(host.head, OLD)
        commands = host.commands()
        self.assertFalse(any("pg_dump" in c for c in commands))
        self.assertFalse(any(" up -d " in f" {c} " for c in commands))

    def test_data_services_are_started_but_never_recreated_before_the_switch(self):
        host = FakeHost()
        self.assertEqual(self._upgrade(host), 0)
        ups = [c for c in host.commands() if " up -d " in f" {c} "]
        [infrastructure] = [c for c in ups if "postgres" in c]
        self.assertTrue(infrastructure.endswith(" up -d --no-recreate postgres pgbouncer redis"), infrastructure)
        [switch] = [c for c in ups if "--remove-orphans" in c]
        self.assertNotIn("--no-recreate", switch)
        self.assertLess(host.commands().index(infrastructure), host.commands().index(switch))

    def test_model_config_is_checked_right_after_build(self):
        host = FakeHost()
        self.assertEqual(self._upgrade(host), 0)
        order = host.commands()
        build = next(i for i, c in enumerate(order) if c.endswith(" build"))
        check = next(i for i, c in enumerate(order)
                     if "run --rm --no-deps ai-service python -m infrastructure.agent.model_config" in c)
        postgres = next(i for i, c in enumerate(order) if "up -d --no-recreate postgres" in c)
        self.assertLess(build, check)
        self.assertLess(check, postgres)

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.deploy = Path(self.directory.name) / "deploy"
        self.deploy.mkdir()
        self.env_file = self.deploy / ".env"
        self.env_file.write_text("".join(f"{k}={v}\n" for k, v in VALID.items()))
        environment = patch.dict(os.environ)
        environment.start()
        self.addCleanup(environment.stop)
        os.environ.pop(AGENT_JOB_ENV, None)  # Tests may themselves run inside an agent job.

    def tearDown(self):
        self.directory.cleanup()

    def _upgrade(self, host, http=200, start_agent=no_agent):
        with redirect_stdout(io.StringIO()):
            return upgrade(self.deploy, self.env_file, "v2", run=host, sleep=lambda s: None,
                           http_status=lambda url, host_header, proto: http, start_agent=start_agent)

    def _rollback(self, host, http=200, start_agent=no_agent):
        with redirect_stdout(io.StringIO()):
            return rollback(self.deploy, self.env_file, run=host, sleep=lambda s: None,
                            http_status=lambda url, host_header, proto: http, start_agent=start_agent)

    def _steps(self, host):
        output = io.StringIO()
        with redirect_stdout(output):
            upgrade(self.deploy, self.env_file, "v2", run=host, sleep=lambda s: None,
                    http_status=lambda url, host_header, proto: 200, start_agent=no_agent)
        return [line[len(STEP_MARKER):] for line in output.getvalue().splitlines() if line.startswith(STEP_MARKER)]

    def test_successful_upgrade_starts_the_agent_unless_run_by_it(self):
        started = []
        self.assertEqual(self._upgrade(FakeHost(), start_agent=lambda *a: started.append(a) or True), 0)
        self.assertEqual(len(started), 1)
        started.clear()
        shutil.rmtree(self.deploy / "backups")  # Backups are named by second and release.
        with patch.dict(os.environ, {AGENT_JOB_ENV: "1"}):
            self._upgrade(FakeHost(), start_agent=lambda *a: started.append(a) or True)
        self.assertEqual(started, [])

    def test_agent_failure_does_not_fail_the_upgrade(self):
        self.assertEqual(self._upgrade(FakeHost(), start_agent=lambda *a: False), 0)

    def test_agent_is_started_with_the_deploy_dir_env_file_and_runner(self):
        started = []
        host = FakeHost()
        self._upgrade(host, start_agent=lambda *a: started.append(a) or True)
        self.assertEqual(started, [(self.deploy, self.env_file, host)])

    def test_failed_upgrade_does_not_start_the_agent(self):
        started = []
        self.assertEqual(self._upgrade(FakeHost(fail_on=(" build",)), start_agent=lambda *a: started.append(a)), 1)
        self.assertEqual(self._upgrade(FakeHost(), http=502, start_agent=lambda *a: started.append(a)), 1)
        self.assertEqual(started, [])

    def test_successful_rollback_starts_the_agent_unless_run_by_it(self):
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        started = []
        self.assertEqual(self._rollback(FakeHost(head=NEW), start_agent=lambda *a: started.append(a) or True), 0)
        self.assertEqual(len(started), 1)
        started.clear()
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        with patch.dict(os.environ, {AGENT_JOB_ENV: "1"}):
            self._rollback(FakeHost(head=NEW), start_agent=lambda *a: started.append(a) or True)
        self.assertEqual(started, [])

    def test_failed_rollback_does_not_start_the_agent(self):
        started = []
        self.assertEqual(self._rollback(FakeHost(), start_agent=lambda *a: started.append(a)), 1)
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        self.assertEqual(self._rollback(FakeHost(head=NEW), http=502, start_agent=lambda *a: started.append(a)), 1)
        self.assertEqual(started, [])

    def test_upgrade_refuses_while_another_release_holds_the_lock(self):
        host = FakeHost()
        with release_lock(self.deploy):
            self.assertEqual(self._upgrade(host), 1)
        self.assertEqual(host.calls, [])

    def test_rollback_refuses_while_locked(self):
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        host = FakeHost(head=NEW)
        with release_lock(self.deploy):
            self.assertEqual(self._rollback(host), 1)
        self.assertEqual(host.calls, [])

    def test_lock_held_by_caller_is_not_taken_again(self):
        with release_lock(self.deploy), patch.dict(os.environ, {RELEASE_LOCK_HELD_ENV: "1"}):
            self.assertEqual(self._upgrade(FakeHost()), 0)

    def test_release_locked_reports_the_holder(self):
        self.assertFalse(release_locked(self.deploy))
        with release_lock(self.deploy):
            self.assertTrue(release_locked(self.deploy))

    def test_upgrade_reports_every_step_in_order(self):
        self.assertEqual(self._steps(FakeHost()), list(STEPS))

    def test_failed_build_stops_reporting_at_build(self):
        self.assertEqual(self._steps(FakeHost(fail_on=(" build",))), ["prepare", "build"])

    def test_frontend_url_override_is_used_for_health(self):
        seen = []
        with patch.dict(os.environ, {"QJUDGE_FRONTEND_URL": "http://frontend:80"}), redirect_stdout(io.StringIO()):
            upgrade(self.deploy, self.env_file, "v2", run=FakeHost(), sleep=lambda s: None,
                    http_status=lambda url, h, p: seen.append(url) or 200, start_agent=no_agent)
        self.assertIn("http://frontend:80/api/health/", seen)

    def test_site_ready_checks_the_recorded_version(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        self.assertTrue(site_ready(self.deploy, self.env_file, run=FakeHost(), http_status=lambda *a: 200))
        self.assertFalse(site_ready(self.deploy, self.env_file, run=FakeHost(), http_status=lambda *a: 502))

    def test_health_check_sends_the_origin_scheme(self):
        seen = []

        def status(url, host_header, proto):
            seen.append((url, host_header, proto))
            return 200

        with redirect_stdout(io.StringIO()):
            upgrade(self.deploy, self.env_file, "v2", run=FakeHost(), sleep=lambda s: None,
                    http_status=status, start_agent=no_agent)
        self.assertIn(("http://127.0.0.1:8080/api/health/", "judge.example.edu", "https"), seen)

    def test_failure_restores_the_deployed_version_even_if_already_checked_out(self):
        # CD checks out the target before running upgrade.
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        host = FakeHost(head=NEW, fail_on=(" build",))
        self.assertEqual(self._upgrade(host), 1)
        self.assertEqual(host.head, OLD)

    def test_failed_rollback_restores_the_current_version(self):
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        host = FakeHost(head=NEW)
        with redirect_stdout(io.StringIO()):
            code = rollback(self.deploy, self.env_file, run=host, sleep=lambda s: None,
                            http_status=lambda url, host_header, proto: 502, start_agent=no_agent)
        self.assertEqual(code, 1)
        self.assertEqual(host.head, NEW)
        last_up = [v for c, v in host.calls if "--remove-orphans" in c][-1]
        self.assertEqual(last_up, "sha-" + NEW[:12])
        self.assertEqual(read_version(self.deploy), {"current": NEW, "previous": OLD})

    def test_upgrade_builds_backs_up_migrates_and_records_versions(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        host = FakeHost()
        self.assertEqual(self._upgrade(host), 0)
        versions = {v for _, v in host.calls if v}
        self.assertEqual(versions, {"sha-" + NEW[:12]})
        order = host.commands()
        build = next(i for i, c in enumerate(order) if c.endswith(" build"))
        backup = next(i for i, c in enumerate(order) if "pg_dump" in c)
        migrate = next(i for i, c in enumerate(order)
                       if "run --rm --no-deps backend python manage.py migrate --noinput" in c)
        ai_migrate = next(i for i, c in enumerate(order)
                          if "run --rm --no-deps ai-service sh -c python -m alembic upgrade head" in c)
        up_all = next(i for i, c in enumerate(order) if "--remove-orphans" in c)
        self.assertLess(build, backup)
        self.assertLess(backup, migrate)
        self.assertLess(migrate, ai_migrate)
        self.assertLess(ai_migrate, up_all)
        self.assertEqual(read_version(self.deploy), {"current": NEW, "previous": OLD})
        [backup_dir] = list((self.deploy / "backups").iterdir())
        self.assertTrue(backup_dir.name.endswith("-" + NEW[:12]))
        for name in ("online_judge.dump", "qjudge_ai.dump"):
            dump = backup_dir / name
            self.assertEqual(dump.read_bytes(), b"dump")
            self.assertEqual(dump.stat().st_mode & 0o777, 0o600)

    def test_upgrade_without_pending_migrations_skips_the_backup(self):
        host = FakeHost(pending=False)
        self.assertEqual(self._upgrade(host), 0)
        order = host.commands()
        version = "sha-" + NEW[:12]
        checks = [i for i, c in enumerate(order) if "migrate --check" in c or "--check-heads" in c]
        self.assertEqual(len(checks), 2)
        self.assertTrue(all(v == version for c, v in host.calls if "--check" in " ".join(c)))
        migrate = next(i for i, c in enumerate(order) if "manage.py migrate --noinput" in c)
        self.assertLess(max(checks), migrate)
        self.assertFalse(any("pg_dump" in c for c in order))
        self.assertFalse((self.deploy / "backups").exists())

    def test_a_check_that_fails_counts_as_pending(self):
        for failing in ("migrate --check", "--check-heads"):
            with self.subTest(failing=failing):
                shutil.rmtree(self.deploy / "backups", ignore_errors=True)
                host = FakeHost(pending=False, fail_on=(failing,))
                self.assertEqual(self._upgrade(host), 0)
                self.assertTrue(any("pg_dump" in c for c in host.commands()))

    def test_failed_upgrade_points_only_to_its_own_backup(self):
        # A retry of the same release finds an older backup with its sha; restoring it would drop later writes.
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        older = self.deploy / "backups" / f"20260101T000000Z-{NEW[:12]}"
        older.mkdir(parents=True)
        for pending, expected in ((False, None), (True, "-" + NEW[:12])):
            with self.subTest(pending=pending):
                output = io.StringIO()
                with redirect_stdout(output):
                    upgrade(self.deploy, self.env_file, "v2", run=FakeHost(pending=pending), sleep=lambda s: None,
                            http_status=lambda url, host_header, proto: 502, start_agent=no_agent)
                if expected is None:
                    self.assertNotIn("Database not restored", output.getvalue())
                else:
                    self.assertIn("Database not restored", output.getvalue())
                    self.assertIn(expected + "/<db>.dump", output.getvalue())
                    self.assertNotIn(older.name, output.getvalue())

    def test_secrets_are_bootstrapped_before_starting_the_stack(self):
        # integrity-resident bind-mounts files that only the secrets bootstrap creates, and
        # `up` creates every container before starting any, so a fresh install needs them first.
        host = FakeHost()
        self.assertEqual(self._upgrade(host), 0)
        order = host.commands()
        up_all = next(i for i, c in enumerate(order) if "--remove-orphans" in c)
        image = "qjudge/backend:sha-" + NEW[:12]
        for script in ("bootstrap_ai_oauth_keys.py", "bootstrap_integrity_secrets.py"):
            index = next(i for i, c in enumerate(order) if c.startswith("docker run") and script in c)
            self.assertIn(f" {image} python /bootstrap/{script}", order[index])
            self.assertLess(index, up_all)

    def test_migration_failure_keeps_services_on_the_previous_version(self):
        host = FakeHost(fail_on=("alembic upgrade head",))
        self.assertEqual(self._upgrade(host), 1)
        self.assertEqual(host.head, OLD)
        self.assertFalse(any("--remove-orphans" in c for c in host.commands()))

    def test_build_failure_restores_checkout_without_touching_services(self):
        host = FakeHost(fail_on=(" build",))
        self.assertEqual(self._upgrade(host), 1)
        self.assertEqual(host.head, OLD)
        self.assertFalse(any(" up " in c for c in host.commands()))
        self.assertFalse((self.deploy / ".version").exists())

    def test_health_failure_brings_back_previous_version(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        host = FakeHost()
        self.assertEqual(self._upgrade(host, http=502), 1)
        self.assertEqual(host.head, OLD)
        last_up = [v for c, v in host.calls if "--remove-orphans" in c][-1]
        self.assertEqual(last_up, "sha-" + OLD[:12])
        self.assertEqual(read_version(self.deploy), {"current": OLD})

    def test_backups_keep_ten(self):
        backups = self.deploy / "backups"
        for index in range(12):
            (backups / f"20260101T0000{index:02d}Z-old").mkdir(parents=True)
        (backups / "notes.env").write_text("kept\n")
        self.assertEqual(self._upgrade(FakeHost()), 0)
        directories = [p for p in backups.iterdir() if p.is_dir()]
        self.assertEqual(len(directories), 10)
        self.assertFalse((backups / "20260101T000000Z-old").exists())
        self.assertTrue((backups / "notes.env").exists())

    def test_images_keep_three_sha_tags_per_repository(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        rows = [f"qjudge/backend\tsha-{i:012d}\t2026-09-0{i} 10:00:00 +0000 UTC" for i in range(1, 6)]
        rows += ["qjudge/backend\tlatest\t2026-09-01 10:00:00 +0000 UTC",
                 "postgres\tsha-000000000001\t2026-09-01 10:00:00 +0000 UTC"]
        host = FakeHost(images="\n".join(rows) + "\n")
        self.assertEqual(self._upgrade(host), 0)
        removed = [c.split()[-1] for c in host.commands() if c.startswith("docker image rm")]
        self.assertEqual(sorted(removed), ["qjudge/backend:sha-000000000001", "qjudge/backend:sha-000000000002"])

    def test_ps_rows_accept_array_and_line_formats(self):
        rows = [{"Service": "backend", "Health": "healthy"}, {"Service": "redis", "Health": ""}]
        self.assertEqual(_ps_rows(json.dumps(rows)), rows)
        self.assertEqual(_ps_rows("\n".join(json.dumps(r) for r in rows) + "\n"), rows)
        self.assertEqual(_ps_rows(""), [])

    def test_rollback_uses_target_compose_before_and_after_terminal_split(self):
        for omitted in ({"terminal-runner"}, {"terminal-worker", "terminal-runner"}):
            with self.subTest(omitted=omitted):
                (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
                old = [c for c in app_containers() if c["Config"]["Labels"]["com.docker.compose.service"] not in omitted]
                host = FakeHost(head=NEW, containers_by_ref={OLD: old})
                host.services_by_ref[OLD] = set(APP_SERVICES) - omitted
                self.assertEqual(self._rollback(host), 0)
                self.assertEqual(read_version(self.deploy)["current"], OLD)
                listing = next(args for args, _ in host.calls if "--quiet" in args)
                self.assertFalse(omitted.intersection(listing))

    def test_failed_switch_restores_without_reporting_verify(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")

        class FailNewStart(FakeHost):
            def __call__(self, args, **kwargs):
                self.fail_on = ("up -d --remove-orphans",) if self.head == NEW else ()
                return super().__call__(args, **kwargs)

        host = FailNewStart()
        self.assertEqual(self._steps(host), list(STEPS[:-1]))
        self.assertEqual(host.head, OLD)
        self.assertEqual(read_version(self.deploy)["current"], OLD)
        self.assertEqual(sum("up -d --remove-orphans" in cmd for cmd in host.commands()), 2)
        self.assertTrue(any("container inspect" in cmd for cmd in host.commands()))

    def test_failed_upgrade_restores_release_without_runner(self):
        (self.deploy / ".version").write_text(f"current={OLD}\n")
        without_runner = [c for c in app_containers() if c["Id"] != "container-terminal-runner"]
        host = FakeHost(head=NEW, containers_by_ref={OLD: without_runner, NEW: without_runner})
        host.services_by_ref[OLD] = set(APP_SERVICES) - {"terminal-runner"}
        with redirect_stdout(io.StringIO()) as log:
            self.assertEqual(upgrade(self.deploy, self.env_file, "v2", run=host, sleep=lambda _: None,
                                     http_status=lambda *_: 200, start_agent=no_agent), 1)
        self.assertIn("Restored sha-" + OLD[:12], log.getvalue())
        self.assertEqual(host.head, OLD)

    def test_rollback_swaps_versions(self):
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        host = FakeHost(head=NEW)
        self.assertEqual(self._rollback(host), 0)
        self.assertEqual(host.head, OLD)
        last_up = [v for c, v in host.calls if "--remove-orphans" in c][-1]
        self.assertEqual(last_up, "sha-" + OLD[:12])
        self.assertEqual(read_version(self.deploy), {"current": OLD, "previous": NEW})

    def test_rollback_points_to_the_backup_taken_before_the_release_it_leaves(self):
        older = self.deploy / "backups" / f"20260101T000000Z-{OLD[:12]}"
        older.mkdir(parents=True)
        for migrated, hinted in ((False, False), (True, True)):
            with self.subTest(migrated=migrated):
                (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
                if migrated:
                    (self.deploy / "backups" / f"20260102T000000Z-{NEW[:12]}").mkdir()
                output = io.StringIO()
                with redirect_stdout(output):
                    rollback(self.deploy, self.env_file, run=FakeHost(head=NEW), sleep=lambda s: None,
                             http_status=lambda url, host_header, proto: 200, start_agent=no_agent)
                self.assertEqual("Database not restored" in output.getvalue(), hinted)
                self.assertNotIn(older.name, output.getvalue())

    def test_rollback_to_legacy_main_accepts_running_workers_without_healthchecks(self):
        # Main 23b3442 disabled ai-worker's image check; celery/reconciler had none.
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        host = FakeHost(head=NEW, containers_by_ref={OLD: app_containers(legacy=True)})
        self.assertEqual(self._rollback(host), 0)
        self.assertEqual(host.head, OLD)
        self.assertEqual(read_version(self.deploy), {"current": OLD, "previous": NEW})

    def test_legacy_rollback_rejects_unhealthy_checked_services(self):
        for service in ("backend", "ai-service", "integrity-resident"):
            with self.subTest(service=service):
                containers = app_containers(legacy=True)
                next(c for c in containers if c["Id"] == f"container-{service}")["State"]["Health"]["Status"] = "unhealthy"
                self._assert_rollback_rejected(containers)

    def test_rollback_requires_enabled_worker_healthchecks_to_be_healthy(self):
        for service in ("celery", "ai-worker", "integrity-reconciler", "terminal-runner", "terminal-worker"):
            for health in ("unhealthy", "starting", None):
                with self.subTest(service=service, health=health):
                    containers = app_containers()
                    state = next(c for c in containers if c["Id"] == f"container-{service}")["State"]
                    if health is None:
                        state.pop("Health")
                    else:
                        state["Health"]["Status"] = health
                    self._assert_rollback_rejected(containers)

    def test_legacy_rollback_rejects_workers_that_are_missing_or_not_running(self):
        for service in ("celery", "ai-worker", "integrity-reconciler"):
            for status in ("missing", "exited", "restarting", "paused"):
                with self.subTest(service=service, status=status):
                    containers = app_containers(legacy=True)
                    container = next(c for c in containers if c["Id"] == f"container-{service}")
                    if status == "missing":
                        containers.remove(container)
                    else:
                        container["State"]["Status"] = status
                    self._assert_rollback_rejected(containers)

    def test_rollback_rejects_exited_container_even_with_last_healthy_status(self):
        containers = app_containers()
        containers[-1]["State"]["Status"] = "exited"
        self._assert_rollback_rejected(containers)

    def test_legacy_rollback_checks_healthchecks_inherited_from_images(self):
        containers = app_containers(legacy=True)
        celery = next(c for c in containers if c["Id"] == "container-celery")
        # Docker's effective Config includes image checks even when Compose omits them.
        celery["Config"]["Healthcheck"] = {"Test": ["CMD", "image-readiness"]}
        celery["State"]["Health"] = {"Status": "unhealthy"}
        self._assert_rollback_rejected(containers)

    def test_rollback_rejects_container_listing_or_inspection_errors(self):
        for command in ("config --services", "ps --all --quiet", "docker container inspect"):
            with self.subTest(command=command):
                (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
                host = FakeHost(head=NEW, fail_on=(command,))
                self.assertEqual(self._rollback(host), 1)
                self.assertEqual(host.head, NEW)
                self.assertEqual(read_version(self.deploy), {"current": NEW, "previous": OLD})

    def _assert_rollback_rejected(self, containers):
        (self.deploy / ".version").write_text(f"current={NEW}\nprevious={OLD}\n")
        host = FakeHost(head=NEW, containers_by_ref={OLD: containers})
        self.assertEqual(self._rollback(host), 1)
        self.assertEqual(host.head, NEW)
        self.assertEqual(read_version(self.deploy), {"current": NEW, "previous": OLD})
        self.assertEqual([v for c, v in host.calls if "--remove-orphans" in c][-1], "sha-" + NEW[:12])

    def test_rollback_without_previous_fails(self):
        (self.deploy / ".version").write_text(f"current={NEW}\n")
        host = FakeHost(head=NEW)
        self.assertEqual(self._rollback(host), 1)
        self.assertEqual(host.head, NEW)



class HttpStatusTests(unittest.TestCase):
    def test_redirects_are_reported_not_followed(self):
        import http.server
        import threading

        class Redirect(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                proto = self.headers.get("X-Forwarded-Proto")
                self.send_response(200 if proto == "https" else 301)
                self.send_header("Location", "https://judge.example.edu/api/health/")
                self.end_headers()

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), Redirect)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/api/health/"
            self.assertEqual(http_status(url, "judge.example.edu", "http"), 301)
            self.assertEqual(http_status(url, "judge.example.edu", "https"), 200)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
