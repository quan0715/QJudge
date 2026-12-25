"""Exercise the managed Compose handoff without Docker, a tunnel or real students."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, call, patch

from qjudge_cli.continuity import (
    BLUE, GREEN, GREEN_API, Handoff, ORIGIN, PROJECT, idle_sockets, web_spec,
)
from qjudge_cli.release import upgrade
from qjudge_cli.tests.test_check import VALID
from qjudge_cli.tests.test_release import FakeHost, OLD, no_agent

VERSION = "sha-123456789abc"


def model():
    services = {}
    volumes = {}
    for name, keys in (("backend", ["media_volume", "static_volume", "judge_tmp"]),
                       ("frontend", ["frontend_asset_history"])):
        services[name] = dict(
            image=f"qjudge/{name}:{VERSION}", healthcheck={}, ports=[8080],
            build={"context": "."}, depends_on={"redis": {}}, networks={"default": {}},
            volumes=[dict(type="volume", source=key) for key in keys],
        )
        volumes.update({key: dict(name=f"{PROJECT}_{key}") for key in keys})
    for key in ("integrity-resident", "ai-service", "ai-worker", "qjudge-mcp", "celery",
                "terminal-runner", "terminal-worker", "integrity-reconciler"):
        services[key] = {}
    return dict(services=services, volumes=volumes)


class ContinuityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.stack = Mock(deploy_dir=self.root)
        self.stack.env = dict(VALID, COMPOSE_PROJECT_NAME=PROJECT, QJUDGE_PUBLIC_ORIGIN=ORIGIN)
        self.stack.compose.return_value = Mock(returncode=0, stdout=json.dumps(model()))
        self.stack.wait.side_effect = lambda check, timeout: check()
        self.stack.git.return_value.returncode = 0
        self.bridge = Handoff(self.stack, VERSION)
        self.bridge.docker = Mock(side_effect=lambda *args, **kwargs: (
            json.dumps([{"Config": {"Image": "qjudge/app:sha-0123456789ab", "Env": []}}])
            if args[0] == "inspect" else "http://backend:8000"))
        self.bridge.up = Mock()
        self.bridge.probe = Mock()
        self.bridge.route = Mock()
        self.bridge.retire = Mock()

    def test_managed_edu_origin_only(self):
        self.stack.env["QJUDGE_PUBLIC_ORIGIN"] = "https://edu.q-judge.com"
        self.bridge.quiet = Mock()
        self.bridge.preflight()
        self.bridge.probe.assert_called_once_with("frontend")
        self.stack.env["QJUDGE_PUBLIC_ORIGIN"] = "https://other.q-judge.com"
        with self.assertRaisesRegex(RuntimeError, "unexpected production site"):
            self.bridge.preflight()

    def test_green_is_private_and_never_duplicates_writer(self):
        app = model()
        spec = web_spec(app, VERSION)
        self.assertEqual(set(spec["services"]), {GREEN_API, GREEN, BLUE})
        for service in spec["services"].values():
            for key in ("build", "ports", "depends_on"):
                self.assertNotIn(key, service)
        self.assertIn(GREEN_API, spec["services"][GREEN]["command"][-1])
        self.assertNotIn("command", spec["services"][BLUE])
        self.assertNotIn("static_volume", spec["volumes"])
        self.assertTrue(all(v["external"] for v in spec["volumes"].values()))
        self.assertIn("ports", app["services"]["frontend"])
        app["volumes"]["media_volume"]["name"] = "other"
        with self.assertRaises(RuntimeError):
            web_spec(app, VERSION)

    def test_exam_check_fails_closed_before_build(self):
        self.bridge.docker.side_effect = None
        for verdict in ("HOLD", "", "IDLE\nERROR"):
            self.bridge.docker.return_value = verdict
            with self.assertRaises(RuntimeError):
                self.bridge.preflight()
        self.bridge.up.assert_not_called()
        self.bridge.retire.assert_not_called()

    def test_recent_browser_activity_also_blocks_change(self):
        self.bridge.docker.side_effect = ["IDLE", "GET /api/v1/contests/abc/exam/heartbeat/ HTTP", ""]
        with self.assertRaisesRegex(RuntimeError, "recent exam traffic"):
            self.bridge.quiet()

    def test_only_successful_background_reads_of_closed_exams_are_idle(self):
        exam = "00000000-0000-0000-0000-000000000002"
        poll = f'edge [time] "GET /api/v1/contests/{exam}/exam/runtime-state/ HTTP/1.1" 200 500'
        self.bridge.docker.side_effect = ["IDLE", poll + "\n" + poll, "", exam]
        self.bridge.quiet()
        for request, closed in (
            (poll, ""),
            (poll.replace("GET", "POST"), exam),
            (poll.replace("200 ", "503 "), exam),
            (poll.replace("runtime-state/", "heartbeat/"), exam),
            (poll.replace("runtime-state/", "runtime-state/?extra=1"), exam),
            (poll.replace("exam/runtime-state/", "submissions/"), exam),
        ):
            with self.subTest(request=request, closed=closed):
                self.bridge.docker.side_effect = ["IDLE", poll + "\n" + request, "", closed]
                with self.assertRaisesRegex(RuntimeError, "recent exam traffic"):
                    self.bridge.quiet()

    def test_only_traffic_of_confirmed_labs_is_idle(self):
        lab = "00000000-0000-0000-0000-000000000001"
        exam = "00000000-0000-0000-0000-000000000002"
        for path in ("exam/runtime-state/", "problems/", "submissions?page=1"):
            line = f'"POST /api/v1/contests/{lab}/{path} HTTP/1.1" 200 500'
            with self.subTest(path=path):
                self.bridge.docker.side_effect = ["IDLE", line, lab]
                self.bridge.quiet()
                for traffic, labs in [(line, ""), (line + "\n" + line.replace(lab, exam), lab)]:
                    self.bridge.docker.side_effect = ["IDLE", traffic, labs]
                    with self.assertRaisesRegex(RuntimeError, "recent exam traffic"):
                        self.bridge.quiet()

    def test_drain_preserves_established_connections(self):
        for port in ("0050", "1F40"):
            self.assertFalse(idle_sockets(f"0: local:{port} remote 01"))
            self.assertTrue(idle_sockets(f"0: local:{port} remote 0A"))

    def test_bad_candidate_leaves_ingress_in_place(self):
        self.bridge.quiet = Mock()
        self.bridge.probe.side_effect = RuntimeError("no JS")
        with self.assertRaisesRegex(RuntimeError, "no JS"):
            self.bridge.deploy(Mock())
        self.bridge.route.assert_not_called()
        self.assertFalse(self.bridge.state.exists())

    def test_start_during_preview_restores_old_config(self):
        self.bridge.quiet = Mock(side_effect=[None, None, RuntimeError("exam")])
        with self.assertRaisesRegex(RuntimeError, "exam"):
            self.bridge.deploy(Mock())
        self.assertTrue(any(c.kwargs.get("data") == "http://backend:8000\n"
                            for c in self.bridge.docker.call_args_list))
        self.assertFalse(self.bridge.state.exists())
        self.assertEqual(self.stack.compose.call_count, 1)

    def test_slow_client_blocks_replacement(self):
        self.bridge.quiet = Mock()
        self.bridge.docker.side_effect = ["http://backend:8000", "worker shutting down", ""]
        with self.assertRaisesRegex(RuntimeError, "draining"):
            self.bridge.deploy(Mock())
        self.assertEqual(self.stack.compose.call_count, 1)

    def test_failure_after_replacement_preserves_green(self):
        self.bridge.quiet = Mock()
        self.stack.app_ready.return_value = False
        with self.assertRaisesRegex(RuntimeError, "readiness"):
            self.bridge.deploy(Mock())
        self.assertEqual(self.bridge.route.call_args_list, [call(GREEN), call(BLUE), call(GREEN)])
        self.bridge.retire.assert_not_called()
        self.assertTrue(self.bridge.state.exists())

    def test_success_keeps_unchanged_services_and_ingress(self):
        self.bridge.quiet = Mock()
        self.bridge.deploy(Mock())
        self.assertEqual(self.bridge.route.call_args_list, [call(GREEN), call(BLUE)])
        self.stack.compose.assert_called_with(VERSION, "up", "-d", "--no-deps", "--timeout", "60", "backend")
        self.bridge.retire.assert_called_once()
        self.assertFalse(self.bridge.state.exists())

    def test_no_legacy_restore_after_failed_handoff(self):
        env = self.root / ".env"
        env.write_text("".join(f"{k}={v}\n" for k, v in self.stack.env.items()))
        (self.root / ".version").write_text(f"current={OLD}\n")
        host = FakeHost(pending=False)
        with patch("qjudge_cli.release.ROOT", self.root), patch("qjudge_cli.release.Handoff") as bridge:
            bridge.return_value.deploy.side_effect = RuntimeError("test failed health")
            self.assertEqual(upgrade(self.root, env, "v2", run=host, start_agent=no_agent), 1)
            bridge.return_value.preflight.assert_called_once()
            bridge.return_value.quiet.assert_called_once()
        self.assertFalse(any("--remove-orphans" in command for command in host.commands()))
        self.assertEqual((self.root / ".version").read_text(), f"current={OLD}\n")
