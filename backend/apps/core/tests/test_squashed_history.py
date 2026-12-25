"""The 5F migration names are durable ledger identities for self-hosted sites."""
from django.db.migrations.loader import MigrationLoader


def test_consolidated_migrations_are_standalone():
    loader = MigrationLoader(None)
    exams = ("contests", "0003_squashed_to_0016")
    submissions = ("submissions", "0003_squashed_to_0005")
    bank = ("question_bank", "0003_squashed_to_0005")
    history = ("contests", "0017_squashed_to_0021")
    for key in (exams, bank, submissions, history):
        assert not loader.disk_migrations[key].replaces
    plan = loader.graph.forwards_plan(history)
    for dependency in (bank, submissions):
        assert plan.index(exams) < plan.index(dependency) < plan.index(history)
    assert bank in loader.graph.forwards_plan(("core", "0002_normalize_entity_appearance"))
