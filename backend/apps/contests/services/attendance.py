"""Record attendance and manage participant state."""
from __future__ import annotations

from typing import Any

from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamEvent,
    ExamEvidenceFrame,
    ExamStatus,
    PatrolRecord,
)
from apps.contests.permissions import can_manage_contest
from apps.contests.services.participant_state import reset_participant_exam_record
from apps.contests.services.participation import ensure_candidate_participant

from .attendance_policy import (
    ATTENDANCE_SCAN_SECONDS,
    ATTENDANCE_EVENT_TYPES,
    AttendanceValidationError,
    ATTENDANCE_REFRESH_SECONDS,
    build_attendance_error_payload,
)
from .attendance_credentials import (
    validate_self_scan_credential,
    build_attendance_qr_value,
    create_attendance_credential,
)
from .attendance_status import (
    get_attendance_required_photo_kinds,
    _is_attendance_purpose_completed,
    _attendance_completed_error_code,
    build_attendance_status,
    roster_attendance_states,
    assert_attendance_allows_start,
    build_participant_attendance_summary,
)


__all__ = [
    "ATTENDANCE_EVENT_TYPES",
    "ATTENDANCE_REFRESH_SECONDS",
    "AttendanceValidationError",
    "User",
    "assert_attendance_allows_start",
    "build_attendance_error_payload",
    "build_attendance_qr_value",
    "build_attendance_status",
    "build_participant_attendance_summary",
    "create_attendance_credential",
    "create_attendance_event",
    "issue_scan_grant",
    "reset_participant_exam_records",
    "revoke_patrol_check_in",
    "roster_attendance_states",
    "validate_self_scan_credential",
]


User = get_user_model()


def issue_scan_grant(contest: Contest, actor, source: str) -> tuple[str, str]:
    # Resolve against the current attempt, even if a different device still shows an older action.
    participant = contest.registrations.filter(user=actor).first()
    if participant:
        if participant.exam_status == ExamStatus.SUBMITTED:
            purpose = "check_out"
        elif participant.exam_status == ExamStatus.NOT_STARTED:
            purpose = "check_in"
        else:
            raise AttendanceValidationError("check_in_only_before_personal_start")
        if _is_attendance_purpose_completed(contest, participant, purpose):
            raise AttendanceValidationError(_attendance_completed_error_code(purpose))
    else:
        purpose = "check_in"
    scope = [str(contest.pk), actor.pk, purpose, source]
    if purpose == "check_out":
        scope.append(str(participant.integrity_attempt_id))
    grant = signing.dumps(scope, salt="attendance-scan-v2")
    return purpose, "scan." + grant


def _event_source(contest, actor, purpose, data, participant):
    token = str(data.get("token") or "")
    if not token.startswith("scan."):
        return validate_self_scan_credential(contest, purpose, token, str(data.get("manual_code") or ""))
    try:
        grant = signing.loads(token[5:], salt="attendance-scan-v2", max_age=ATTENDANCE_SCAN_SECONDS)
    except signing.BadSignature:
        raise AttendanceValidationError("invalid_attendance_token") from None
    if contest.attendance_patrol or contest.attendance_proctor_only or grant[:3] != [str(contest.pk), actor.pk, purpose]:
        raise AttendanceValidationError("invalid_attendance_token")
    if purpose == "check_out" and grant[4:] != [str(participant.integrity_attempt_id)]:
        raise AttendanceValidationError("invalid_attendance_token")
    return grant[3]


def _resolve_self_scan_event(
    contest: Contest,
    actor,
    data: dict[str, Any],
) -> dict[str, Any]:
    purpose = data["purpose"]
    if data.get("user_id"):
        raise AttendanceValidationError("user_id_forbidden_for_self_scan")

    # Self check-in is one of the two actions that create the attempt record;
    # starting the exam is the other.
    try:
        participant = ensure_candidate_participant(contest, actor)
    except PermissionDenied:
        raise AttendanceValidationError("not_registered") from None

    participant = ContestParticipant.objects.select_for_update().get(pk=participant.pk)
    credential_source = _event_source(contest, actor, purpose, data, participant)
    if purpose == "check_in" and participant.exam_status != ExamStatus.NOT_STARTED:
        return {"error_code": "check_in_only_before_personal_start"}
    if purpose == "check_out" and participant.exam_status != ExamStatus.SUBMITTED:
        return {"error_code": "checkout_not_available_until_submitted"}
    if _is_attendance_purpose_completed(contest, participant, purpose):
        return {"error_code": _attendance_completed_error_code(purpose)}

    previous_attempt_count = ExamEvent.objects.filter(
        contest=contest,
        user=actor,
        event_type=ATTENDANCE_EVENT_TYPES[purpose],
    ).count()
    metadata = {
        "attendance_purpose": purpose,
        "attendance_mode": "student_self_scan",
        "attendance_attempt": previous_attempt_count + 1,
        "attendance_repeat": previous_attempt_count > 0,
        "attendance_action": f"re_{purpose}" if previous_attempt_count > 0 else purpose,
        "attendance_credential_source": credential_source,
        "source_module": ExamEvidenceFrame.SourceModule.ATTENDANCE,
        "device_kind": str(data.get("device_kind") or ""),
        "client_observed_at_ms": data.get("client_observed_at_ms"),
        "photo_required": True,
        "photo_policy": contest.attendance_photo_policy,
        "required_photo_kinds": get_attendance_required_photo_kinds(contest),
    }
    return {"target_user": actor, "participant": participant, "metadata": metadata}


def _resolve_teacher_assisted_event(
    contest: Contest,
    actor,
    data: dict[str, Any],
) -> dict[str, Any]:
    purpose = data["purpose"]
    if not can_manage_contest(actor, contest):
        raise AttendanceValidationError("attendance_teacher_permission_required")
    if contest.attendance_patrol and purpose != "check_in":
        raise AttendanceValidationError("attendance_not_enabled")
    if data.get("token"):
        raise AttendanceValidationError("token_forbidden_for_teacher_assisted")
    if not data.get("user_id"):
        raise AttendanceValidationError("user_id_required")
    reason = str(data.get("reason") or "").strip()
    if not reason:
        raise AttendanceValidationError("reason_required")
    # A student may not have an attempt record yet; assisted check-in creates it
    # exactly as their own check-in would.
    student = User.objects.filter(pk=data["user_id"]).first()
    try:
        participant = ensure_candidate_participant(contest, student)
    except PermissionDenied:
        raise AttendanceValidationError("participant_not_found") from None

    participant = ContestParticipant.objects.select_for_update().get(pk=participant.pk)
    if _is_attendance_purpose_completed(contest, participant, purpose):
        return {"error_code": _attendance_completed_error_code(purpose)}
    if purpose == "check_in" and not contest.attendance_patrol and participant.exam_status != ExamStatus.NOT_STARTED:
        return {"error_code": "check_in_only_before_personal_start"}
    if purpose == "check_out" and participant.exam_status != ExamStatus.SUBMITTED:
        return {"error_code": "checkout_not_available_until_submitted"}

    metadata = {
        "patrol": contest.attendance_patrol,
        "attendance_purpose": purpose,
        "attendance_mode": "teacher_assisted",
        "assisted_by_user_id": actor.id,
        "assisted_by_username": actor.username,
        "reason": reason,
        "source_module": ExamEvidenceFrame.SourceModule.ATTENDANCE,
        "photo_required": False,
        "required_photo_kinds": [],
    }
    return {"target_user": participant.user, "participant": participant, "metadata": metadata}


@transaction.atomic
def create_attendance_event(
    *,
    contest: Contest,
    actor,
    data: dict[str, Any],
) -> dict[str, Any]:
    mode = data["mode"]
    purpose = data["purpose"]

    if mode == "student_self_scan":
        resolved = _resolve_self_scan_event(contest, actor, data)
    elif mode == "teacher_assisted":
        resolved = _resolve_teacher_assisted_event(contest, actor, data)
    else:
        raise AttendanceValidationError("invalid_attendance_mode")

    if "error_response" in resolved or "error_code" in resolved:
        return resolved

    target_user = resolved["target_user"]
    participant = resolved["participant"]
    metadata = resolved["metadata"]

    event = ExamEvent.objects.create(
        contest=contest,
        user=target_user,
        event_type=ATTENDANCE_EVENT_TYPES[purpose],
        metadata=metadata,
    )
    if data.get("patrol_note") or data.get("patrol_photo"):
        metadata["has_patrol_record"] = True
        PatrolRecord.objects.create(
            event=event, note=data.get("patrol_note", ""), photo=data.get("patrol_photo", b""),
        )
    evidence_cluster_id = f"attendance-{event.id}"
    metadata["evidence_cluster_id"] = evidence_cluster_id
    event.metadata = metadata
    event.save(update_fields=["metadata"])
    return {
        "payload": {
            "event_id": event.id,
            "purpose": purpose,
            "source_module": ExamEvidenceFrame.SourceModule.ATTENDANCE,
            "evidence_cluster_id": evidence_cluster_id,
            "recorded_at": event.created_at.isoformat(),
            "attendance_status": build_attendance_status(contest, participant),
        }
    }


@transaction.atomic
def revoke_patrol_check_in(contest, actor, user_id, event_id):
    """Revoke only the observed patrol event. Never reset an exam attempt."""
    if not contest.attendance_patrol or not can_manage_contest(actor, contest):
        raise PermissionDenied()
    participant = ContestParticipant.objects.select_for_update().filter(contest=contest, user_id=user_id).first()
    if not participant:
        return False
    event = ExamEvent.objects.select_for_update().filter(
        pk=event_id, contest=contest, user_id=user_id, event_type=ATTENDANCE_EVENT_TYPES["check_in"],
        metadata__patrol=True,
    ).first()
    if not event or event.metadata.get("revoked_by"):
        return False
    PatrolRecord.objects.filter(event=event).delete()
    event.metadata.update(revoked_by=actor.pk, revoked_at=timezone.now().isoformat())
    event.save(update_fields=["metadata"])
    return True


def reset_participant_exam_records(
    contest: Contest,
    user_id: int,
    *,
    activity_user=None,
) -> dict[str, Any]:
    try:
        participant = ContestParticipant.objects.select_related("user").get(
            contest=contest,
            user_id=user_id,
        )
    except ContestParticipant.DoesNotExist:
        raise AttendanceValidationError("participant_not_found") from None

    reset_summary = reset_participant_exam_record(
        participant,
        activity_user=activity_user,
        activity_details=f"Reset exam record for {participant.user.username}",
    )
    participant.refresh_from_db()

    return {
        **reset_summary,
        "attendance_status": build_attendance_status(contest, participant),
    }
