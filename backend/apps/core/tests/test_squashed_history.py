from unittest.mock import patch

from django.db.migrations.loader import MigrationLoader
from django.db.migrations.recorder import MigrationRecorder


def test_history_prefixes():
    # Include both orders for the parallel 0004 and 0011 branches.
    original = MigrationLoader(None, replace_migrations=False)
    fresh = MigrationLoader(None)
    groups = {key: m for key, m in fresh.replacements.items() if "_squashed_to_" in key[1]}
    assert len(groups) == 4
    for key, migration in groups.items():
        assert all(old in original.graph.nodes for old in migration.replaces)
        for old in migration.replaces:
            applied = dict.fromkeys(original.graph.forwards_plan(old))
            for dependency in original.replacements.values():
                if (dependency.app_label, dependency.name) in applied:
                    applied.update(dict.fromkeys(dependency.replaces))
            with patch.object(MigrationRecorder, "applied_migrations", return_value=applied):
                db = object()
                loader = MigrationLoader(db)
                loader.check_consistent_history(db)
                assert not loader.detect_conflicts()
                if not set(migration.replaces).issubset(applied):
                    assert key not in loader.graph.nodes
                    assert old in loader.graph.nodes
                else:
                    assert key in loader.applied_migrations
