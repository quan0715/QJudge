"""PostgreSQL-only upgrade checks. Run inside the disposable backend CI job."""
import os
import subprocess
import sys
import tempfile
from contextlib import contextmanager, nullcontext
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from verify_migration_baseline import schema_snapshot
from django.db import connection, connections
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder


# Pin both sides of the comparison so future migrations do not move the goalposts.
CURRENT = "106de675d83dfa6cedee0943885709f4e1884f71"
RELEASES = (
    "90b66bbf8d4e7481159734a77f112565011480d7",  # contests 0014
    "08c72c03613bfe5f044612095ec892a591a8fe72",  # contests 0019
    CURRENT,
)
TARGETS = [
    ("contests", "0017_squashed_to_0021"),
    ("core", "0002_normalize_entity_appearance"),
    ("admin", "0003_logentry_add_action_flag_choices"),
    ("oauth2_provider", "0010_application_allowed_origins"),
    ("sessions", "0001_initial"),
    ("token_blacklist", "0013_alter_blacklistedtoken_options_and_more"),
    ("problems", "0002_current_baseline"),
]
SEED = """
from datetime import timedelta
from django.utils import timezone
from apps.users.models import User
from apps.contests.models import Contest, ContestParticipant
owner = User.objects.create_user(username='upgrade-probe')
now = timezone.now()
for policy in ("manual", "automatic"):
    # Before contests.0016 the deadline determined which exams were retained
    # as manual. Later releases expose the same column under two ORM names.
    manual = policy == "manual"
    end = now - timedelta(days=1) if manual else now + timedelta(days=1)
    exam = Contest.objects.create(owner=owner, name=policy, status='published',
        contest_type='coding', start_time=now-timedelta(days=2), end_time=end,
        results_published=False, cheat_detection_enabled=False)
    for field in ("manual_results", "legacy_manual_results"):
        if hasattr(exam, field):
            Contest.objects.filter(pk=exam.pk).update(**{field: manual})
            break
    ContestParticipant.objects.create(contest=exam, user=owner, started_at=exam.start_time,
        started_as_student=True, exam_status='submitted', left_at=now-timedelta(days=1))
"""


@contextmanager
def isolated():
    name = "upgrade_" + uuid4().hex
    quoted = connection.ops.quote_name(name)
    with connection.cursor() as cursor:
        cursor.execute(f"CREATE DATABASE {quoted}")
    connections.databases[name] = {**connection.settings_dict, "NAME": name}
    db = connections[name]
    try:
        yield db
    finally:
        db.close()
        with connection.cursor() as cursor:
            cursor.execute(f"DROP DATABASE {quoted}")


def install(db, release):
    url = urlsplit(os.environ["DATABASE_URL"])._replace(path="/" + db.alias).geturl()
    env = {**os.environ, "DATABASE_URL": url}
    env.pop("PYTHONPATH", None)
    with tempfile.TemporaryDirectory() as root:
        archive = subprocess.check_output(["git", "archive", release, "backend"])
        subprocess.run(["tar", "-xf", "-", "-C", root], input=archive, check=True)
        for args in (["migrate", "--noinput", "-v", "0"], ["shell", "-c", SEED]):
            subprocess.run([sys.executable, "manage.py", *args], cwd=Path(root) / "backend",
                           env=env, check=True)


def only_ledger(execute, sql, params, many, context):
    op = sql.lstrip().split(None, 1)[0].upper()
    if op not in {"SELECT", "SHOW", "BEGIN", "COMMIT", "SAVEPOINT", "RELEASE"}:
        assert op == "INSERT" and '"django_migrations"' in sql, sql
    return execute(sql, params, many, context)


def upgrade(db, completed=False):
    executor = MigrationExecutor(db)
    loader = executor.loader
    loader.check_consistent_history(db)
    # A partial replacement expands to the original chain for this connection.
    targets = [key if key in loader.graph.nodes else loader.disk_migrations[key].replaces[-1]
               for key in TARGETS]
    plan = executor.migration_plan(targets)
    assert not any(backwards for _, backwards in plan)
    if completed:
        assert not plan, plan
    with db.execute_wrapper(only_ledger) if completed else nullcontext():
        executor.migrate(targets)
    after = MigrationExecutor(db)
    after.loader.check_consistent_history(db)
    assert after.migration_plan(TARGETS) == []
    applied = MigrationRecorder(db).applied_migrations()
    for key, migration in after.loader.replacements.items():
        if "_squashed_to_" in key[1]:
            assert key in applied and set(migration.replaces) <= applied.keys()


def main():
    assert os.environ["DJANGO_SETTINGS_MODULE"] == "config.settings.test"
    with isolated() as db:
        upgrade(db)
        expected = schema_snapshot(db)
    for release in RELEASES:
        with isolated() as db:
            install(db, release)
            if release == CURRENT:
                assert schema_snapshot(db) == expected
            upgrade(db, completed=release == CURRENT)
            assert schema_snapshot(db) == expected, release
            with db.cursor() as cursor:
                cursor.execute("""
                    SELECT c.legacy_manual_results, c.results_published, p.exam_status,
                           p.left_at = c.end_time, p.pending_report_hash IS NULL
                    FROM contests c JOIN contest_participants p ON p.contest_id = c.id
                    WHERE c.name IN ('manual', 'automatic') ORDER BY c.name
                """)
                assert cursor.fetchall() == [
                    (False, False, "submitted", False, True),
                    (True, False, "submitted", True, True),
                ]
            print(f"{release[:12]}: schema, publication policy, submission and ledger verified.")


if __name__ == "__main__":
    main()
