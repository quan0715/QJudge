"""Resolve evidence ownership within a locked upload scope."""
from __future__ import annotations

from uuid import UUID

from rest_framework.exceptions import PermissionDenied

from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamIntegrityRun,
    IntegrityBatchAdmission,
)
from apps.contests.services.integrity_evidence_windows import _participant_incident_events


def _lock_evidence_scope(run, participant, upload_scope):
    """Caller owns an atomic block; release no authorization lock before writing."""
    from .exam_schedule import lock_exam_runs
    from .integrity_upload_grants import admit_checkpoint

    Contest.objects.select_for_update().get(pk=run.contest_id)
    lock_exam_runs(run.contest_id)
    run = ExamIntegrityRun.objects.select_for_update().get(pk=run.pk)
    participant = ContestParticipant.objects.select_for_update().get(
        pk=participant.pk, contest_id=run.contest_id)
    if upload_scope is None:
        raise PermissionDenied("Resident evidence requires the trusted upload scope.")
    run, participant, _ = admit_checkpoint(run.contest, participant, upload_scope, None,
        request_device=upload_scope["device_id"], has_evidence=True)
    return run, participant


def _resident_event_owner(run, participant, event):
    """Historical ownership comes only from the immutable gateway admission."""
    if (event.integrity_run_id != run.pk or event.contest_id != run.contest_id
            or event.user_id != participant.user_id):
        return None
    metadata = event.metadata if isinstance(event.metadata, dict) else {}
    integrity = metadata.get("integrity", {})
    if not isinstance(integrity, dict) or integrity.get("late_unverified") is True:
        return None
    try:
        batch_id = UUID(str(metadata.get("receipt_batch_id")))
    except (ValueError, TypeError):
        return None
    admission = IntegrityBatchAdmission.objects.filter(run=run, participant=participant,
        batch_id=batch_id, late_unverified=False).first()
    if admission is None or integrity.get("device_id") != admission.device_id:
        return None
    owner = {"device_id": admission.device_id, "attempt_id": str(admission.attempt_id)}
    if integrity.get("attempt_id", owner["attempt_id"]) != owner["attempt_id"]:
        return None
    return owner


def _require_evidence_owner(run, participant, upload_scope, event, chunk=None):
    owner = _resident_event_owner(run, participant, event)
    expected = None if upload_scope is None else {
        "device_id": upload_scope["device_id"], "attempt_id": str(upload_scope["attempt_id"])}
    if owner is None or owner != expected:
        raise PermissionDenied("Evidence device or attempt scope mismatch.")
    if chunk is not None:
        metadata = chunk.metadata if isinstance(chunk.metadata, dict) else {}
        if (chunk.integrity_run_id != run.pk or chunk.participant_id != participant.pk
                or metadata.get("integrity_upload_scope", owner) != owner):
            raise PermissionDenied("Evidence chunk ownership mismatch.")
    return owner


def _owned_evidence_events(run, participant, upload_scope):
    events = _participant_incident_events(run, participant)
    owner = {"device_id": upload_scope["device_id"], "attempt_id": str(upload_scope["attempt_id"])}
    return [event for event in events if _resident_event_owner(run, participant, event) == owner]
