"""Apply integrity events and their exam policy atomically."""
from __future__ import annotations

import hmac
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamEvent,
    ExamIntegrityRun,
    ExamStatus,
)
from apps.contests.services.activity_log import log_contest_activity
from apps.contests.services.exam_submission import finalize_submission
from apps.contests.integrity.registry import registry_action_is_penalty

from .integrity_command_types import _ACTIONS, IntegrityCommandRejected, RecordIntegrityEvent
from .integrity_command_validation import _positive_int


def _definition_for_event(
    run: ExamIntegrityRun,
    event_type: str,
) -> tuple[str, dict[str, object], str]:
    snapshot = run.registry_snapshot
    if type(snapshot) is not dict:
        raise IntegrityCommandRejected("invalid_frozen_registry")
    if snapshot.get("version") != run.registry_version:
        raise IntegrityCommandRejected("invalid_frozen_registry")
    definitions = snapshot.get("definitions")
    if type(definitions) is not dict:
        raise IntegrityCommandRejected("invalid_frozen_registry")

    match = None
    for definition_id, raw_definition in definitions.items():
        if type(definition_id) is not str or type(raw_definition) is not dict:
            raise IntegrityCommandRejected("invalid_frozen_registry")
        signals = raw_definition.get("signals")
        if type(signals) is not dict:
            raise IntegrityCommandRejected("invalid_frozen_registry")
        for phase in ("triggered", "escalated", "restored"):
            if signals.get(phase) == event_type:
                if match is not None:
                    raise IntegrityCommandRejected("invalid_frozen_registry")
                match = (definition_id, dict(raw_definition), phase)
    if match is None:
        raise IntegrityCommandRejected("event_not_in_frozen_registry")
    return match


def _default_event_action(definition: dict, phase: str, delayed_delivery: bool) -> str:
    action = definition.get("action")
    if action == "record_event":
        action = "record"
    signals = definition.get("signals")
    if action not in _ACTIONS or type(signals) is not dict:
        raise IntegrityCommandRejected("invalid_frozen_registry")
    if delayed_delivery or phase == "restored":
        return "audit"
    if phase == "triggered" and (signals.get("escalated") or signals.get("restored")):
        return "record"
    return action


def _existing_command_event(
    *,
    command_id: UUID,
    run_id: UUID,
    participant_id: int,
    event_type: str,
    command_fingerprint: str,
) -> ExamEvent | None:
    existing = ExamEvent.all_records.filter(integrity_command_id=command_id).first()
    if existing is None:
        return None
    if (
        existing.integrity_run_id != run_id
        or existing.user_id
        != ContestParticipant.objects.only("user_id").get(pk=participant_id).user_id
        or existing.event_type != event_type
    ):
        raise IntegrityCommandRejected("command_id_conflict")
    metadata = existing.metadata
    integrity_metadata = (
        metadata.get("integrity")
        if type(metadata) is dict
        else None
    )
    existing_fingerprint = (
        integrity_metadata.get("command_fingerprint")
        if type(integrity_metadata) is dict
        else None
    )
    if (
        type(existing_fingerprint) is str
        and hmac.compare_digest(existing_fingerprint, command_fingerprint)
    ):
        return existing
    raise IntegrityCommandRejected("command_id_conflict")


def _pause_reason(event_type: str) -> str:
    reasons = {
        "connectivity_timeout": (
            "Connection timeout: no client checkpoint received for 60 seconds; "
            "pre-check is required to continue"
        ),
        "listener_tampered": (
            "Listener tampered: anti-cheat integrity check failed; "
            "pre-check is required to continue"
        ),
        "screen_share_stopped": (
            "Screen share recovery timed out; pre-check is required to continue"
        ),
        "webcam_stopped": (
            "Webcam recovery timed out; pre-check is required to continue"
        ),
        "multiple_displays": (
            "Multiple displays detected; pre-check is required to continue"
        ),
    }
    return reasons.get(event_type, f"Monitoring recovery required: {event_type}")


def _apply_registry_action(
    participant: ContestParticipant,
    *,
    event_type: str,
    phase: str,
    action: str,
    definition: dict[str, object],
) -> None:
    if action == "audit":
        return

    update_fields: list[str] = []
    signals = definition.get("signals")
    if type(signals) is not dict:
        raise IntegrityCommandRejected("invalid_frozen_registry")
    if registry_action_is_penalty(phase, action, definition):
        participant.violation_count += 1
        update_fields.append("violation_count")

    if action == "pause" and participant.exam_status == ExamStatus.IN_PROGRESS:
        participant.exam_status = ExamStatus.PAUSED
        participant.locked_at = None
        participant.lock_reason = _pause_reason(event_type)
        update_fields.extend(["exam_status", "locked_at", "lock_reason"])
        log_contest_activity(
            participant.contest,
            participant.user,
            "update_participant",
            f"Paused for monitoring re-check due to {event_type}",
        )
    elif action == "lock" and participant.exam_status in {
        ExamStatus.IN_PROGRESS,
        ExamStatus.PAUSED,
    }:
        participant.exam_status = ExamStatus.LOCKED
        participant.locked_at = timezone.now()
        participant.lock_reason = f"System lock: {event_type}"
        update_fields.extend(["exam_status", "locked_at", "lock_reason"])
        log_contest_activity(
            participant.contest,
            participant.user,
            "lock_user",
            f"Auto-locked due to {event_type}",
        )
    elif action == "submit":
        if update_fields:
            participant.save(update_fields=list(dict.fromkeys(update_fields)))
        finalize_submission(
            participant,
            submit_reason=f"Auto-submitted: {event_type}",
            activity_user=participant.user,
            activity_action_type="auto_submit",
            activity_details=f"Auto-submitted: {event_type}",
        )
        return

    if update_fields:
        participant.save(update_fields=list(dict.fromkeys(update_fields)))


def _policy_suppression_reason(run: ExamIntegrityRun, definition_id: str) -> str | None:
    # A teacher may disable webcam during a frozen run. Pending worker timers
    # must retain their evidence without enforcing a requirement that no longer applies.
    if definition_id == "webcam" and not (
        run.policy_snapshot.get("webcam_required") is True and run.contest.webcam_required
    ):
        return "webcam_not_required"
    return None


@transaction.atomic
def record_integrity_event(command: RecordIntegrityEvent) -> ExamEvent:
    contest_id = ExamIntegrityRun.objects.values_list("contest_id", flat=True).get(pk=command.run_id)
    Contest.objects.select_for_update().get(pk=contest_id)
    run = (
        ExamIntegrityRun.objects.select_for_update(of=("self",))
        .select_related("contest")
        .get(pk=command.run_id)
    )
    participant = (
        ContestParticipant.objects.select_for_update()
        .select_related("contest", "user")
        .filter(pk=command.participant_id, contest_id=run.contest_id)
        .first()
    )
    if participant is None:
        raise IntegrityCommandRejected("participant_run_scope_mismatch")

    definition_id, definition, phase = _definition_for_event(
        run,
        command.event_type,
    )
    default_action = _default_event_action(definition, phase, command.delayed_delivery)
    if command.action not in {default_action, "audit"}:
        raise IntegrityCommandRejected("command_action_registry_mismatch")
    if participant.exam_status not in {
        ExamStatus.IN_PROGRESS,
        ExamStatus.PAUSED,
        ExamStatus.LOCKED,
        ExamStatus.SUBMITTED,
    }:
        raise IntegrityCommandRejected("participant_not_active")

    existing = _existing_command_event(
        command_id=command.command_id,
        run_id=run.id,
        participant_id=participant.id,
        event_type=command.event_type,
        command_fingerprint=command.command_fingerprint,
    )
    if existing is not None:
        return existing

    late_unverified = False
    from .integrity_availability import connectivity_overlaps_observed_gap
    platform_gap = connectivity_overlaps_observed_gap(run, command)
    from apps.contests.models import IntegrityBatchAdmission
    try:
        receipt_id = UUID(str(command.metadata.get("receipt_batch_id")))
    except (ValueError, TypeError, AttributeError):
        receipt_id = None
    late_unverified = not IntegrityBatchAdmission.objects.filter(
        run=run, participant=participant, device_id=command.device_id,
        attempt_id=participant.integrity_attempt_id, batch_id=receipt_id,
        late_unverified=False).exists()
    policy_suppression = _policy_suppression_reason(run, definition_id)
    effective_action = (
        "audit"
        if (
            command.delayed_delivery
            or late_unverified
            or platform_gap
            or policy_suppression is not None
            or participant.exam_status == ExamStatus.SUBMITTED
        )
        else command.action
    )
    metadata = dict(command.metadata)
    metadata["integrity"] = {
        "action": effective_action,
        "definition_id": definition_id,
        "device_id": command.device_id,
        "evidence": command.evidence,
        "phase": phase,
        "requested_action": command.action,
        "command_fingerprint": command.command_fingerprint,
        "late_unverified": late_unverified,
        **({"counted_as_violation": False} if command.event_type == "clipboard_action" else {}),
        **({"evidence_gap": command.metadata["evidence_gap"]} if command.metadata.get("evidence_gap") else {}),
        **({"suppressed_reason": "platform_gap"} if platform_gap else {}),
        **({"suppressed_reason": policy_suppression} if policy_suppression else {}),
    }
    event = ExamEvent.objects.create(
        contest=run.contest,
        user=participant.user,
        integrity_run=run,
        integrity_command_id=command.command_id,
        incident_id=command.incident_id,
        event_type=command.event_type,
        event_definition_version=run.registry_version,
        event_schema_version=_positive_int(
            definition.get("schema_version"),
            "invalid_frozen_registry",
        ),
        client_occurred_at_ms=command.client_occurred_at_ms,
        server_received_at=command.server_received_at,
        worker_processed_at=command.worker_processed_at,
        delayed_delivery=command.delayed_delivery,
        metadata=metadata,
    )
    if platform_gap:
        run.metrics = {**run.metrics, "backend_suppressed_connectivity_commands":
                       run.metrics.get("backend_suppressed_connectivity_commands", 0) + 1}
        run.save(update_fields=["metrics", "updated_at"])
    if (
        not command.delayed_delivery
        and not late_unverified
        and participant.exam_status != ExamStatus.SUBMITTED
    ):
        _apply_registry_action(
            participant,
            event_type=command.event_type,
            phase=phase,
            action=effective_action,
            definition=definition,
        )
    return event
