"""Select incident windows and prepare evidence delivery."""
from __future__ import annotations

from uuid import NAMESPACE_URL, uuid5

from apps.contests.models import ContestParticipant, ExamEvidenceChunk, ExamIntegrityRun
from apps.contests.services.integrity_evidence_windows import (
    EvidenceDelivery,
    EvidenceRetainWindow,
    _evidence_retain_windows_for_events,
    _nonnegative_int,
    _participant_incident_events,
    _source_has_terminal_coverage,
    _unavailable_markers_from_events,
)

from .integrity_evidence_ownership import _owned_evidence_events


def _retain_command(
    run: ExamIntegrityRun,
    window: EvidenceRetainWindow,
) -> dict[str, object]:
    identity = ":".join(
        (
            str(run.id),
            str(window.incident_id),
            str(window.event_id),
            ",".join(window.sources),
            str(window.start_at_ms),
            str(window.end_at_ms),
        )
    )
    return {
        "command_id": str(uuid5(NAMESPACE_URL, f"qjudge:retain-evidence:{identity}")),
        "incident_id": str(window.incident_id),
        "event_id": str(window.event_id),
        "sources": list(window.sources),
        "start_at_ms": window.start_at_ms,
        "end_at_ms": window.end_at_ms,
    }


def build_evidence_delivery(
    run: ExamIntegrityRun,
    participant: ContestParticipant,
    now_ms: int,
    upload_scope=None,
) -> EvidenceDelivery:
    """Return the replay-safe pending retain projection and release watermark."""

    if type(now_ms) is not int or now_ms < 0:
        raise ValueError("now_ms must be a nonnegative integer")
    events = (_owned_evidence_events(run, participant, upload_scope) if upload_scope is not None
        else list(_participant_incident_events(run, participant)))
    windows = _evidence_retain_windows_for_events(
        run,
        events,
        after_ms=0,
    )
    unavailable_markers = _unavailable_markers_from_events(events)
    chunks = list(
        ExamEvidenceChunk.objects.filter(
            integrity_run=run,
            participant=participant,
        )
    )
    if upload_scope is not None:
        event_ids = {event.pk for event in events}
        chunks = [chunk for chunk in chunks if chunk.exam_event_id in event_ids]
    unresolved = []
    for window in windows:
        unresolved_sources = tuple(
            source
            for source in window.sources
            if not _source_has_terminal_coverage(
                run,
                window,
                chunks,
                unavailable_markers,
                source,
            )
        )
        if unresolved_sources:
            unresolved.append(
                EvidenceRetainWindow(
                    incident_id=window.incident_id,
                    event_id=window.event_id,
                    sources=unresolved_sources,
                    start_at_ms=window.start_at_ms,
                    end_at_ms=window.end_at_ms,
                    max_segment_ms=window.max_segment_ms,
                )
            )
    policy = run.policy_snapshot if type(run.policy_snapshot) is dict else {}
    evidence_policy = policy.get("evidence")
    minimum_buffer_ms = (
        _nonnegative_int(evidence_policy.get("minimum_local_buffer_ms"))
        if type(evidence_policy) is dict
        else None
    )
    if minimum_buffer_ms is None:
        minimum_buffer_ms = 60_000
    release_before_ms = max(0, now_ms - minimum_buffer_ms)
    if unresolved:
        release_before_ms = min(
            release_before_ms,
            min(window.start_at_ms for window in unresolved),
        )
    return EvidenceDelivery(
        pending_commands=tuple(_retain_command(run, window) for window in unresolved),
        release_before_ms=release_before_ms,
    )
