"""Exercise rendered host files without contacting Docker, Traefik or Dokploy."""

import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from qjudge_cli.dokploy.deployment import Deployment


SOURCE = Path(__file__).resolve().parents[2] / "dokploy" / "continuity"


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class StagingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dest = Path(temp.name) / "out"
        self.site = json.loads((SOURCE / "site.example.json").read_text())
        self.cfg = dict(self.site, branch="dev", api_key_file="do-not-copy-this-field")
        self.render = load(SOURCE / "render.py").render
        self.render(self.cfg, self.site, self.dest)
        self.bridge = load(self.dest / "bridge.py")

    def test_reject_wrong_host_and_unsafe_parameters(self):
        for key, value in [("branch", "main"), ("project", "another"), ("repo", "/tmp")]:
            cfg = {**self.cfg, key: value}
            with self.assertRaises(ValueError):
                self.render(cfg, self.site, self.dest.parent / "wrong")
            with self.assertRaises(RuntimeError):
                self.bridge.assert_host(cfg)
        for key, value in [
            ("runtime", "/srv/../other"),
            ("user", "root"),
            ("public_origin", "https://production.example.com"),
            ("green_project", "bad$input-green"),
            ("prune_default_builder", "false"),
        ]:
            with self.assertRaises(ValueError):
                self.render(
                    {**self.cfg, key: value}, {**self.site, key: value}, self.dest.parent / "wrong"
                )
        with self.assertRaises(FileExistsError):
            self.render(self.cfg, self.site, self.dest)

    def test_render_is_private_and_media_bypasses_web(self):
        for file in self.dest.rglob("*"):
            if file.is_file():
                self.assertNotIn(b"do-not-copy-this-field", file.read_bytes())
        self.assertEqual(self.dest.stat().st_mode & 0o077, 0)
        self.assertEqual(self.bridge.HOST, "staging.example.com")
        media = (self.dest / "qj-staging-livekit.yml").read_text()
        self.assertIn("http://example-staging-livekit-1:7880", media)
        self.assertNotIn("frontend", media)
        self.assertIn('Cookie: ""', media)

    def test_green_reuses_only_expected_data_volumes(self):
        green = self.bridge.GREEN
        backend = {
            "volumes": [{"type": "volume", "source": i} for i in ("static_volume", "media_volume")],
            "healthcheck": {},
        }
        app = {
            "services": {"frontend": {}, "backend": backend, "postgres": {}},
            "volumes": {"media_volume": {"name": "example-staging_media_volume"}},
        }
        spec = self.bridge.compose(app)
        self.assertEqual(set(spec["services"]), {green + "-backend", green + "-frontend"})
        self.assertEqual(spec["services"][green + "-frontend"]["ports"], ["127.0.0.1:18081:80"])
        self.assertEqual(
            spec["volumes"],
            {"media_volume": {"external": True, "name": "example-staging_media_volume"}},
        )
        self.assertEqual(len(backend["volumes"]), 2)
        app["volumes"]["media_volume"]["name"] = "other"
        with self.assertRaises(RuntimeError):
            self.bridge.compose(app)

    def test_busy_frontend_is_not_retired(self):
        b = self.bridge
        row = {
            "Id": "test",
            "Config": {"Labels": {"com.docker.compose.service": b.GREEN + "-frontend"}},
            "HostConfig": {"AutoRemove": False},
            "State": {"Running": True},
        }
        docker = Mock(return_value="0: 00000000:0050 00000000:ABCD 01")
        with patch.multiple(
            b,
            ROUTE=self.dest / "route",
            ready=Mock(return_value=True),
            edge=Mock(return_value=True),
            inspect=Mock(return_value=[row]),
            docker=docker,
        ), patch.object(b.time, "sleep"):
            self.assertFalse(b.retire())
            self.assertTrue(docker.called)
            self.assertTrue(all(call.args[0] == "exec" for call in docker.call_args_list))
            row["HostConfig"]["AutoRemove"] = True
            with self.assertRaises(RuntimeError):
                b.retire()

    def test_draining_failure_aborts_before_update(self):
        b = self.bridge
        api = Mock()

        class Base:
            config = self.cfg

            def execute(self, sha, step, log):
                self.api("compose.update", {"composeFile": "{}"})

        Base.api = api
        back = Mock()
        with patch.multiple(
            b,
            STATE=self.dest / "state",
            ROUTE=self.dest / "route",
            promote=Mock(),
            media_ready=Mock(return_value=True),
            ready=Mock(return_value=True),
            edge=Mock(return_value=True),
            wait=Mock(side_effect=RuntimeError("busy")),
            back=back,
        ), patch.object(b.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "busy"):
                b.install_hook(Base)().execute("a" * 40, Mock(), Mock())
            back.assert_called_once()
            api.assert_not_called()

    def test_redeploy_preserves_distinct_staging_rollback(self):
        agent = Deployment(self.cfg)
        agent.current = Mock(return_value={"sha": "a", "previous": "b"})
        self.assertEqual(agent.previous_revision("a"), "b")
        self.assertEqual(agent.previous_revision("c"), "a")
        agent.branch = "main"
        self.assertEqual(agent.previous_revision("a"), "a")

    def test_retention_protects_backups_live_containers_and_local_changes(self):
        import os
        from contextlib import redirect_stdout
        from io import StringIO

        gc = load(self.dest / "retain.py")
        root = self.dest.resolve()
        gc.root = root
        gc.releases = root / "releases"
        rev = [c * 40 for c in "0123456789abcde"]

        def tag(sha, name="backend"):
            return "qjudge/" + name + ":sha-" + sha[:12]

        for i, sha in enumerate(rev):
            folder = gc.releases / sha
            folder.mkdir(parents=True)
            os.utime(folder, (1000 + i, 1000 + i))
        (gc.releases / rev[0] / "deploy").mkdir()
        (root / "agent-current").symlink_to(gc.releases / rev[0] / "deploy")
        (root / "deployed.json").write_text(json.dumps({"sha": rev[0], "previous": rev[1]}))
        backup = root / "backups" / "snapshot"
        backup.mkdir(parents=True)
        (backup / "compose.json").write_text(tag(rev[2]))
        changed = gc.releases / rev[3]
        (changed / "personal").write_text("preserve")
        os.utime(changed, (1, 1))
        with patch.object(gc.subprocess, "check_output", return_value=b""):
            self.assertFalse(gc.identical(changed))
        rows = [
            dict(
                Image="in-use",
                Config=dict(
                    Image=tag(rev[0], name), Labels={"com.docker.compose.project": self.site["project"]}
                ),
                State={"Running": True},
                Mounts=[{"Source": str(gc.releases / rev[4] / "deploy")}],
            )
            for name in ("frontend", "backend")
        ]
        images = [
            dict(
                Id="in-use" if s == rev[5] else s,
                Config=dict(Labels={"org.opencontainers.image.revision": s}),
            )
            for s in rev
        ]
        removed = []

        def docker(*args):
            if args[0] == "ps":
                return "container"
            if args[0] == "inspect":
                return json.dumps(rows)
            if args[:2] == ("image", "ls"):
                return "\n".join(map(tag, rev))
            if args[:2] == ("image", "inspect"):
                return json.dumps(images)
            if args[:3] == ("image", "rm", "--no-prune"):
                removed.extend(args[3:])
                return ""
            raise AssertionError(args)

        with patch.multiple(
            gc,
            docker=docker,
            run=Mock(return_value=" ".join(rev[:7])),
            identical=lambda p: p != changed,
        ), patch.object(gc.shutil, "rmtree") as delete, redirect_stdout(StringIO()):
            gc.collect(False)
            delete.assert_not_called()
            self.assertFalse(removed)
            gc.collect(True)
            self.assertEqual(removed, [tag(rev[6])])
            delete.assert_called_once_with(gc.releases / rev[6])

    def test_only_identical_healthy_resident_is_reused(self):
        b = self.bridge
        sha = "a" * 40
        current = "qjudge/integrity-resident:sha-" + "b" * 12
        candidate = "qjudge/integrity-resident:sha-" + sha[:12]
        before = {"image": current, "environment": {"WAIT": "350"}}
        after = {**before, "image": candidate}
        container = {
            "Image": "old-id",
            "Config": {
                "Image": current,
                "Env": ["WAIT=350"],
                "Labels": {
                    "com.docker.compose.project": b.PROJECT,
                    "com.docker.compose.service": b.RESIDENT,
                },
            },
            "State": {"Running": True, "Health": {"Status": "healthy"}},
        }
        old = {
            "Os": "linux",
            "Architecture": "arm64",
            "RootFS": {"Layers": ["base", "code"]},
            "Config": {"Labels": {b.REVISION: "b" * 40}, "User": "10001"},
            "Id": "old-id",
        }
        new = {**old, "Id": "new-id", "Config": {**old["Config"], "Labels": {b.REVISION: sha}}}

        def docker(*args):
            if args == ("inspect", b.PROJECT + "-integrity-resident-1"):
                return json.dumps([container])
            self.assertEqual(args, ("image", "inspect", current, candidate))
            return json.dumps([old, new])

        with patch.object(b, "docker", docker):
            self.assertTrue(b.reusable_resident(before, after, sha))
            self.assertFalse(b.reusable_resident(before, {**after, "environment": {}}, sha))
            for field, value in [
                ("RootFS", {"Layers": ["different"]}),
                ("Architecture", "amd64"),
                ("Config", {**new["Config"], "User": "0"}),
                ("Config", {"Labels": {b.REVISION: sha, "other": "1"}, "User": "10001"}),
            ]:
                with patch.dict(new, {field: value}):
                    self.assertFalse(b.reusable_resident(before, after, sha))
            with patch.dict(container["Config"], {"Env": ["WAIT=0"]}):
                self.assertFalse(b.reusable_resident(before, after, sha))
            with patch.dict(container, {"Image": "different-id"}):
                self.assertFalse(b.reusable_resident(before, after, sha))
            container["State"]["Health"]["Status"] = "starting"
            self.assertFalse(b.reusable_resident(before, after, sha))

    def test_real_resident_upgrade_checks_for_recent_activity(self):
        b = self.bridge
        for result in ("", "HOLD", "unexpected"):
            with patch.object(b, "docker", return_value=result), self.assertRaises(RuntimeError):
                b.require_idle_resident()
        with patch.object(b, "docker", return_value="preamble\nIDLE"):
            b.require_idle_resident()

    def test_render_pins_only_resident_and_holds_changed_worker(self):
        b = self.bridge
        config = {**self.cfg, "agent_url": "http://localhost", "token_file": "/run/test"}
        deploy = b.install_hook(Deployment)(config)
        deploy.candidate = "a" * 40
        deploy.log = Mock()
        old = "qjudge/integrity-resident:sha-" + "b" * 12

        def render():
            app = {"services": {b.RESIDENT: {"image": old}, "backend": {"image": "qjudge/backend:old"}}}
            return json.loads(deploy.render_app(app, "sha-" + "a" * 12))["services"]

        with patch.object(b, "reusable_resident", return_value=True), patch.object(
            b, "require_idle_resident"
        ) as guard:
            spec = render()
            self.assertEqual(spec[b.RESIDENT]["image"], old)
            self.assertEqual(
                spec[b.RESIDENT]["environment"]["INTEGRITY_RESIDENT_RECEIPT_WAIT_MS"], "350"
            )
            self.assertEqual(spec["backend"]["image"], "qjudge/backend:sha-" + "a" * 12)
            guard.assert_not_called()
        with patch.object(b, "reusable_resident", return_value=False), patch.object(
            b, "require_idle_resident", side_effect=RuntimeError("active")
        ):
            with self.assertRaisesRegex(RuntimeError, "active"):
                render()

    def test_new_activity_while_draining_returns_to_blue_before_update(self):
        b = self.bridge

        class Base:
            config = self.cfg
            api = Mock()

            def execute(self, sha, step, log):
                self.replacing_resident = True
                self.api("compose.update", {"composeFile": "{}"})

        with patch.multiple(
            b,
            STATE=self.dest / "state",
            ROUTE=self.dest / "route",
            promote=Mock(),
            media_ready=Mock(return_value=True),
            ready=Mock(return_value=True),
            edge=Mock(return_value=True),
            wait=Mock(),
            back=Mock(),
            require_idle_resident=Mock(side_effect=RuntimeError("active")),
        ), patch.object(b.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "active"):
                b.install_hook(Base)().execute("a" * 40, Mock(), Mock())
            b.back.assert_called_once()
            Base.api.assert_not_called()
