"""Report unavailable evidence and reconcile coverage."""
from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from apps.contests.models import (
    ContestParticipant,
    ExamEvidenceChunk,
    ExamEvent,
    ExamIntegrityRun,
)
from apps.contests.services.integrity_evidence_windows import (
    IntegrityEvidenceRejected,
    _SOURCE_KINDS,
    _UNAVAILABLE_MARKERS_KEY,
    _UNAVAILABLE_MARKER_VERSION,
    _evidence_retain_windows_for_events,
    _unavailable_marker_signature,
    _unavailable_markers_from_events,
)

from .integrity_evidence_ownership import (
    _lock_evidence_scope,
    _require_evidence_owner,
    _owned_evidence_events,
)


def report_evidence_unavailable(
    chunk: ExamEvidenceChunk,
    *,
    reason: str,
    upload_scope=None,
) -> ExamEvidenceChunk:
    with transaction.atomic():
        run, participant = _lock_evidence_scope(chunk.integrity_run, chunk.participant, upload_scope)
        locked = ExamEvidenceChunk.objects.select_for_update().get(pk=chunk.pk)
        owner = _require_evidence_owner(run, participant, upload_scope, locked.exam_event, locked)
        if locked.status == ExamEvidenceChunk.Status.VERIFIED:
            raise IntegrityEvidenceRejected("verified_evidence_cannot_be_unavailable")
        metadata = dict(locked.metadata) if type(locked.metadata) is dict else {}
        if owner:
            metadata["integrity_upload_scope"] = owner
        metadata["unavailable_reason"] = reason
        metadata["unavailable_reported_at"] = timezone.now().isoformat()
        locked.status = ExamEvidenceChunk.Status.UNAVAILABLE
        locked.metadata = metadata
        locked.save(update_fields=["status", "metadata"])
        return locked


def report_evidence_unavailable_projection(
    run: ExamIntegrityRun,
    participant: ContestParticipant,
    event: ExamEvent,
    *,
    source: str,
    reason: str,
    upload_scope=None,
) -> tuple[dict[str, object], ...]:
    """Record server-signed terminal coverage when no media chunk exists."""

    if type(source) is not str or source not in _SOURCE_KINDS:
        raise IntegrityEvidenceRejected("evidence_source_disabled")
    if type(reason) is not str or not 1 <= len(reason) <= 256:
        raise IntegrityEvidenceRejected("invalid_evidence_unavailable_reason")
    with transaction.atomic():
        locked_run, participant = _lock_evidence_scope(run, participant, upload_scope)
        if (
            locked_run.session_state not in {"active", "draining"}
            or locked_run.data_state != ExamIntegrityRun.DataState.OPEN
        ):
            raise IntegrityEvidenceRejected("evidence_run_not_accepting_uploads")
        ContestParticipant.objects.select_for_update().only("pk").get(
            pk=participant.pk,
            contest_id=locked_run.contest_id,
        )
        locked_event = (
            ExamEvent.objects.select_for_update()
            .filter(
                pk=event.pk,
                integrity_run=locked_run,
                contest_id=locked_run.contest_id,
                user_id=participant.user_id,
                incident_id=event.incident_id,
            )
            .first()
        )
        if locked_event is None or locked_event.incident_id is None:
            raise IntegrityEvidenceRejected("evidence_projection_not_found")
        _require_evidence_owner(locked_run, participant, upload_scope, locked_event)
        events = list(_owned_evidence_events(locked_run, participant, upload_scope))
        windows = [
            window
            for window in _evidence_retain_windows_for_events(
                locked_run,
                events,
                after_ms=0,
            )
            if (
                window.incident_id == locked_event.incident_id
                and window.event_id == locked_event.id
                and source in window.sources
            )
        ]
        if not windows:
            raise IntegrityEvidenceRejected("evidence_source_disabled")

        metadata = (
            dict(locked_event.metadata) if type(locked_event.metadata) is dict else {}
        )
        existing = _unavailable_markers_from_events([locked_event])
        existing_by_window = {
            (
                marker["run_id"],
                marker["participant_id"],
                marker["incident_id"],
                marker["event_id"],
                marker["source"],
                marker["start_at_ms"],
                marker["end_at_ms"],
            ): marker
            for marker in existing
        }
        for window in windows:
            identity = (
                str(locked_run.id),
                participant.id,
                str(window.incident_id),
                window.event_id,
                source,
                window.start_at_ms,
                window.end_at_ms,
            )
            if identity in existing_by_window:
                continue
            payload = {
                "version": _UNAVAILABLE_MARKER_VERSION,
                "run_id": str(locked_run.id),
                "participant_id": participant.id,
                "incident_id": str(window.incident_id),
                "event_id": window.event_id,
                "source": source,
                "start_at_ms": window.start_at_ms,
                "end_at_ms": window.end_at_ms,
                "reason": reason,
            }
            existing_by_window[identity] = payload

        stored_markers = []
        for marker in sorted(
            existing_by_window.values(),
            key=lambda item: (
                str(item["incident_id"]),
                item["event_id"],
                item["source"],
                item["start_at_ms"],
                item["end_at_ms"],
            ),
        ):
            stored_markers.append(
                {
                    **marker,
                    "signature": _unavailable_marker_signature(marker),
                }
            )
        metadata[_UNAVAILABLE_MARKERS_KEY] = stored_markers
        locked_event.metadata = metadata
        locked_event.save(update_fields=["metadata"])
        return tuple(
            marker
            for marker in existing_by_window.values()
            if (
                marker["run_id"] == str(locked_run.id)
                and marker["participant_id"] == participant.id
                and marker["incident_id"] == str(locked_event.incident_id)
                and marker["event_id"] == locked_event.id
                and marker["source"] == source
            )
        )
