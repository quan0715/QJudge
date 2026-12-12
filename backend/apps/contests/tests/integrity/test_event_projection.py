from types import SimpleNamespace

import pytest

from apps.contests.integrity.registry import build_registry_snapshot, registry_action_is_penalty
from apps.contests.services.integrity_event_projection import (
    event_penalized,
    event_priority,
)


@pytest.mark.parametrize("action", ["record", "audit"])
def test_clipboard_is_evidence_only_in_frozen_registry(action):
    definition = build_registry_snapshot()["definitions"]["clipboard"]
    assert not registry_action_is_penalty("triggered", action, definition)


def test_historical_clipboard_projects_as_information():
    definition = build_registry_snapshot()["definitions"]["clipboard"]
    definition["priority"] = 1
    event = SimpleNamespace(
        event_type="clipboard_action",
        metadata={"source": "clipboard_detector", "content": "answer", "integrity": {
            "definition_id": "clipboard", "phase": "triggered", "action": "record",
        }},
        integrity_run=SimpleNamespace(registry_snapshot={"definitions": {"clipboard": definition}}),
    )
    assert event_priority(event) == 2
    assert not event_penalized(event)
    assert event.metadata["content"] == "answer"


def test_forbidden_actions_still_count():
    definition = build_registry_snapshot()["definitions"]["forbidden_action"]
    assert registry_action_is_penalty("triggered", "record", definition)


def test_missing_registry_definition_cannot_become_a_penalty():
    event = SimpleNamespace(
        event_type="exit_fullscreen",
        metadata={"integrity": {"definition_id": "missing", "phase": "escalated", "action": "record"}},
        integrity_run=SimpleNamespace(registry_snapshot={"definitions": {}}),
    )
    assert not event_penalized(event)


def test_malformed_historical_definition_id_is_safe():
    event = SimpleNamespace(
        event_type="exit_fullscreen",
        metadata={"integrity": {"definition_id": [], "phase": "escalated", "action": "record"}},
        integrity_run=SimpleNamespace(registry_snapshot={"definitions": {}}),
    )
    assert event_priority(event) == 3
    assert not event_penalized(event)


@pytest.mark.parametrize("client_ms", [None, 0, 1760000000123])
def test_feed_and_serializer_use_the_same_event_time(client_ms):
    from datetime import datetime, timezone

    from apps.contests.serializers import ExamEventSerializer
    from apps.contests.services.participant_dashboard import build_event_feed

    created = datetime(2026, 1, 1, tzinfo=timezone.utc)
    event = SimpleNamespace(
        id=1, event_type="clipboard_action", incident_id=None,
        client_occurred_at_ms=client_ms, created_at=created, metadata={},
    )
    expected = created if client_ms is None else datetime.fromtimestamp(client_ms / 1000, timezone.utc)
    assert ExamEventSerializer().get_occurred_at(event) == expected
    feed = build_event_feed(
        user_id=1, user_name="student", exam_events=[event], activities=[], evidence_by_event={},
    )
    assert feed[0]["first_at"] == feed[0]["last_at"] == expected.isoformat()
