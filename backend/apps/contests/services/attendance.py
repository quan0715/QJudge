"""QR attendance domain service."""
from __future__ import annotations

import secrets
import string
from typing import Any, Literal, get_args

from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.core.cache import cache
from django.db.models import Count, Q
from django.utils import timezone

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
from rest_framework.exceptions import PermissionDenied

ATTENDANCE_REFRESH_SECONDS = 300
ATTENDANCE_TOKEN_MAX_AGE_SECONDS = ATTENDANCE_REFRESH_SECONDS
ATTENDANCE_SCAN_SECONDS = 600
ATTENDANCE_QR_PREFIX = "qj-att:v2"
ATTENDANCE_CACHE_PREFIX = "contest-attendance-token"
ATTENDANCE_MANUAL_CODE_CACHE_PREFIX = "contest-attendance-manual-code"
ATTENDANCE_ACTIVE_CREDENTIAL_CACHE_PREFIX = "contest-attendance-active-credential"
ATTENDANCE_MANUAL_CODE_ALPHABET = "0123456789"
ATTENDANCE_MANUAL_CODE_LENGTH = 6
ATTENDANCE_EVENT_TYPES = {
    "check_in": "attendance_check_in",
    "check_out": "attendance_check_out",
}
ATTENDANCE_EVENT_PURPOSES = {value: key for key, value in ATTENDANCE_EVENT_TYPES.items()}
ATTENDANCE_READY_STATUSES = {"photo_confirmed", "teacher_assisted"}
ATTENDANCE_PHOTO_KIND_BY_POLICY = {
    "room": ["room"],
    "room_and_selfie": ["room", "selfie"],
}

# Single source of truth for attendance error codes. Mirror this list verbatim
# in frontend/src/features/contest/attendance/attendanceErrorCodes.ts; the
# parity is asserted by tests on both sides.
AttendanceErrorCode = Literal[
    "attendance_check_in_already_completed",
    "attendance_check_in_required",
    "attendance_check_out_already_completed",
    "attendance_credential_conflict",
    "attendance_manual_code_generation_failed",
    "attendance_not_enabled",
    "attendance_teacher_permission_required",
    "attendance_token_required",
    "check_in_only_before_personal_start",
    "checkout_not_available_until_submitted",
    "invalid_attendance_manual_code",
    "invalid_attendance_mode",
    "invalid_attendance_purpose",
    "invalid_attendance_request",
    "invalid_attendance_token",
    "not_registered",
    "participant_not_found",
    "reason_required",
    "token_forbidden_for_teacher_assisted",
    "user_id_forbidden_for_self_scan",
    "user_id_required",
]
ATTENDANCE_ERROR_CODES: tuple[AttendanceErrorCode, ...] = get_args(AttendanceErrorCode)


User = get_user_model()


class AttendanceValidationError(ValueError):
    """Attendance validation failure with a safe public error code."""

    def __init__(self, code: AttendanceErrorCode) -> None:
        self.code = code
        super().__init__(code)

ATTENDANCE_ERROR_MESSAGES: dict[AttendanceErrorCode, str] = {
    "attendance_check_in_already_completed": "Attendance check-in has already been completed.",
    "attendance_check_in_required": (
        "Please complete attendance check-in before starting the exam."
    ),
    "attendance_check_out_already_completed": "Attendance check-out has already been completed.",
    "attendance_credential_conflict": "Use either QR token or manual code, not both.",
    "attendance_manual_code_generation_failed": (
        "Failed to generate an attendance code. Please try again."
    ),
    "attendance_not_enabled": "Attendance check-in is not enabled for this contest.",
    "attendance_teacher_permission_required": (
        "You do not have permission to record attendance for this contest."
    ),
    "attendance_token_required": "Attendance token or manual code is required.",
    "check_in_only_before_personal_start": "Check-in is only available before entering the exam.",
    "checkout_not_available_until_submitted": "Check-out is only available after submitting the exam.",
    "invalid_attendance_manual_code": "The attendance code is invalid or expired.",
    "invalid_attendance_mode": "Invalid attendance mode.",
    "invalid_attendance_purpose": "Invalid attendance purpose.",
    "invalid_attendance_request": "Invalid attendance request.",
    "invalid_attendance_token": "The attendance QR code is invalid or expired.",
    "not_registered": "Only members of this contest's classroom can check in.",
    "participant_not_found": "Participant not found.",
    "reason_required": "Reason is required.",
    "token_forbidden_for_teacher_assisted": "QR token is not accepted for teacher-assisted attendance.",
    "user_id_forbidden_for_self_scan": "User id is not accepted for student self scan.",
    "user_id_required": "Participant user id is required.",
}
assert set(ATTENDANCE_ERROR_MESSAGES.keys()) == set(ATTENDANCE_ERROR_CODES), (
    "ATTENDANCE_ERROR_MESSAGES must define a message for every AttendanceErrorCode"
)


def _token_cache_key(token: str) -> str:
    return f"{ATTENDANCE_CACHE_PREFIX}:{token}"


def _manual_code_cache_key(code: str) -> str:
    return f"{ATTENDANCE_MANUAL_CODE_CACHE_PREFIX}:{code}"


def _active_credential_cache_key(contest: Contest) -> str:
    return f"{ATTENDANCE_ACTIVE_CREDENTIAL_CACHE_PREFIX}:v2:{contest.id}"


def build_attendance_error_payload(code: AttendanceErrorCode) -> dict[str, Any]:
    return {
        "code": code,
        "error": {
            "message": ATTENDANCE_ERROR_MESSAGES[code],
        },
    }


def normalize_attendance_manual_code(value: str) -> str:
    return "".join(char for char in value if char in string.digits)


def format_attendance_manual_code(value: str) -> str:
    return normalize_attendance_manual_code(value)


def _generate_attendance_manual_code() -> str:
    return "".join(secrets.choice(ATTENDANCE_MANUAL_CODE_ALPHABET) for _ in range(ATTENDANCE_MANUAL_CODE_LENGTH))


def _credential_cache_timeout_seconds() -> int:
    return ATTENDANCE_TOKEN_MAX_AGE_SECONDS


def _parse_cached_datetime(value: Any):
    if isinstance(value, timezone.datetime):
        return value if timezone.is_aware(value) else timezone.make_aware(value)
    if not isinstance(value, str):
        return None
    try:
        parsed = timezone.datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if timezone.is_aware(parsed) else timezone.make_aware(parsed)


def _is_active_credential_fresh(value: Any, *, now=None) -> bool:
    if not isinstance(value, dict):
        return False
    expires_at = _parse_cached_datetime(value.get("expires_at"))
    if expires_at is None:
        return False
    return (now or timezone.now()) < expires_at


def _public_attendance_credential(payload: dict[str, Any]) -> dict[str, str]:
    return {
        "token": str(payload["token"]),
        "manual_code": format_attendance_manual_code(str(payload["manual_code"])),
        "issued_at": str(payload.get("issued_at") or ""),
        "expires_at": str(payload.get("expires_at") or ""),
        "generation": str(payload.get("generation") or "1"),
    }


def _build_attendance_credential_payload(
    contest: Contest,
    *,
    token: str,
    manual_code: str,
    generation: int,
) -> dict[str, Any]:
    issued_at = timezone.now()
    expires_at = issued_at + timezone.timedelta(seconds=ATTENDANCE_TOKEN_MAX_AGE_SECONDS)
    return {
        "contest_id": str(contest.id),
        "token": token,
        "manual_code": manual_code,
        "issued_at": issued_at.isoformat(),
        "expires_at": expires_at.isoformat(),
        "generation": generation,
    }


def _generate_new_attendance_credential(
    contest: Contest,
    previous: dict[str, Any] | None,
) -> dict[str, str]:
    token = secrets.token_urlsafe(32)
    generation = int(previous.get("generation") or 0) + 1 if isinstance(previous, dict) else 1
    for _attempt in range(12):
        manual_code = _generate_attendance_manual_code()
        payload = _build_attendance_credential_payload(
            contest,
            token=token,
            manual_code=manual_code,
            generation=generation,
        )
        cache_timeout = _credential_cache_timeout_seconds()
        if cache.add(
            _manual_code_cache_key(manual_code),
            payload,
            timeout=cache_timeout,
        ):
            cache.set(
                _token_cache_key(token),
                payload,
                timeout=cache_timeout,
            )
            cache.set(
                _active_credential_cache_key(contest),
                payload,
                timeout=cache_timeout,
            )
            return _public_attendance_credential(payload)
    raise AttendanceValidationError("attendance_manual_code_generation_failed")


def create_attendance_credential(contest: Contest, purpose: str) -> dict[str, str]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    active_key = _active_credential_cache_key(contest)
    active = cache.get(active_key)
    if _is_active_credential_fresh(active):
        return _public_attendance_credential(active)

    # Serialize only rotation, including simultaneous opens on different workers.
    with transaction.atomic():
        Contest.objects.select_for_update().only("pk").get(pk=contest.pk)
        active = cache.get(active_key)
        if _is_active_credential_fresh(active):
            return _public_attendance_credential(active)
        return _generate_new_attendance_credential(contest, active)


def validate_attendance_cache_payload(contest: Contest, purpose: str, value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise AttendanceValidationError("invalid_attendance_token")
    if str(value.get("contest_id")) != str(contest.id) or purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_token")
    if not _is_active_credential_fresh(value):
        raise AttendanceValidationError("invalid_attendance_token")
    return value


def validate_attendance_token(contest: Contest, purpose: str, token: str) -> dict[str, Any]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    value = cache.get(_token_cache_key(token))
    return validate_attendance_cache_payload(contest, purpose, value)


def validate_attendance_manual_code(contest: Contest, purpose: str, manual_code: str) -> dict[str, Any]:
    if purpose not in ATTENDANCE_EVENT_TYPES:
        raise AttendanceValidationError("invalid_attendance_purpose")
    normalized = normalize_attendance_manual_code(manual_code)
    if len(normalized) != ATTENDANCE_MANUAL_CODE_LENGTH:
        raise AttendanceValidationError("invalid_attendance_manual_code")
    value = cache.get(_manual_code_cache_key(normalized))
    try:
        return validate_attendance_cache_payload(contest, purpose, value)
    except AttendanceValidationError:
        raise AttendanceValidationError("invalid_attendance_manual_code") from None


def build_attendance_qr_value(token: str) -> str:
    return f"{ATTENDANCE_QR_PREFIX}:{token}"


def get_attendance_required_photo_kinds(contest: Contest) -> list[str]:
    return ATTENDANCE_PHOTO_KIND_BY_POLICY.get(contest.attendance_photo_policy or "room", ["room"])


def _current_checkout(participant, created_at):
    # Check-in spans re-entry. Only a departure after this submission counts.
    # Legacy manual submissions may have no timestamp.
    return participant.exam_status == ExamStatus.SUBMITTED and (
        participant.left_at is None or created_at >= participant.left_at
    )


def roster_attendance_states(contest: Contest, participants) -> dict:
    """Resolve both arrival and departure, including in-person confirmations."""
    if not contest.attendance_check_enabled:
        return {}
    by_user = {p.user_id: p for p in participants}
    required = len(get_attendance_required_photo_kinds(contest))
    events = ExamEvent.objects.filter(
        contest=contest, event_type__in=ATTENDANCE_EVENT_TYPES.values(), user_id__in=by_user.keys(),
    ).order_by().values("pk", "user_id", "event_type", "metadata", "created_at").annotate(
        uploaded=Count("evidence_frames", filter=Q(
            evidence_frames__source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
            evidence_frames__status=ExamEvidenceFrame.Status.UPLOADED,
        )),
    )
    states = {}
    for event in events:
        if (event["metadata"] or {}).get("revoked_by"):
            continue
        if (event["metadata"] or {}).get("patrol"):
            by_user[event["user_id"]].patrol_event_id = event["pk"]
            by_user[event["user_id"]].has_patrol_record = bool(event["metadata"].get("has_patrol_record"))
        uid = (event["user_id"], ATTENDANCE_EVENT_PURPOSES[event["event_type"]])
        if uid[1] == "check_out" and not _current_checkout(by_user[uid[0]], event["created_at"]):
            continue
        if _staff_confirmed(event["metadata"]) or event["uploaded"] >= required:
            states[uid] = "confirmed"
        else:
            states.setdefault(uid, "pending")
    return states


def _staff_confirmed(metadata) -> bool:
    return (isinstance(metadata, dict) and metadata.get("attendance_mode") == "teacher_assisted"
            and metadata.get("photo_required") is False and bool(metadata.get("assisted_by_user_id")))


def _uploaded_evidence_count(event: ExamEvent | None) -> int:
    if event is None:
        return 0
    return ExamEvidenceFrame.objects.filter(
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
    ).count()


def _status_for_event(contest: Contest, event: ExamEvent | None) -> str:
    if event is None:
        return "missing"
    metadata = event.metadata if isinstance(event.metadata, dict) else {}
    uploaded_evidence_count = _uploaded_evidence_count(event)
    required_evidence_count = len(get_attendance_required_photo_kinds(contest))
    if metadata.get("attendance_mode") == "teacher_assisted":
        return "teacher_assisted" if _staff_confirmed(metadata) or uploaded_evidence_count >= required_evidence_count else "event_created"
    if uploaded_evidence_count >= required_evidence_count:
        return "photo_confirmed"
    return "event_created"


def _status_for_attendance_purpose(contest: Contest, participant: ContestParticipant, event_type: str) -> str:
    events = list(
        ExamEvent.objects.filter(contest=contest, user=participant.user, event_type=event_type)
        .order_by("-created_at", "-id")
    )
    events = [e for e in events if not (e.metadata or {}).get("revoked_by")]
    if event_type == ATTENDANCE_EVENT_TYPES["check_out"]:
        events = [event for event in events if _current_checkout(participant, event.created_at)]
    if not events:
        return "missing"
    latest_status = _status_for_event(contest, events[0])
    if latest_status in ATTENDANCE_READY_STATUSES:
        return latest_status
    for event in events[1:]:
        status = _status_for_event(contest, event)
        if status in ATTENDANCE_READY_STATUSES:
            return status
    return latest_status


def _is_attendance_purpose_completed(
    contest: Contest,
    participant: ContestParticipant,
    purpose: str,
) -> bool:
    return (
        _status_for_attendance_purpose(
            contest,
            participant,
            ATTENDANCE_EVENT_TYPES[purpose],
        )
        in ATTENDANCE_READY_STATUSES
    )


def _attendance_completed_error_code(purpose: str) -> AttendanceErrorCode:
    if purpose == "check_out":
        return "attendance_check_out_already_completed"
    return "attendance_check_in_already_completed"


def build_attendance_status(contest: Contest, participant: ContestParticipant | None) -> dict[str, Any]:
    if not contest.attendance_check_enabled:
        return {
            "attendanceRequired": False,
            "photoPolicy": contest.attendance_photo_policy,
            "requiredPhotoKinds": get_attendance_required_photo_kinds(contest),
            "checkInStatus": "not_required",
            "checkOutStatus": "unavailable",
            "canCheckIn": False,
            "canStartExam": True,
            "canCheckOut": False,
        }
    if contest.attendance_patrol:
        # Identity verification is independent of the attempt and its clock.
        return {
            "attendanceRequired": False,
            "photoPolicy": contest.attendance_photo_policy,
            "requiredPhotoKinds": [],
            "checkInStatus": _status_for_attendance_purpose(
                contest, participant, ATTENDANCE_EVENT_TYPES["check_in"]
            ) if participant else "missing",
            "checkOutStatus": "unavailable",
            "canCheckIn": False,
            "canStartExam": True,
            "canCheckOut": False,
        }
    if participant is None:
        return {
            "attendanceRequired": True,
            "photoPolicy": contest.attendance_photo_policy,
            "requiredPhotoKinds": get_attendance_required_photo_kinds(contest),
            "checkInStatus": "missing",
            "checkOutStatus": "unavailable",
            "canCheckIn": True,
            "canStartExam": False,
            "canCheckOut": False,
        }

    check_in_status = _status_for_attendance_purpose(contest, participant, ATTENDANCE_EVENT_TYPES["check_in"])
    check_out_status = "unavailable"
    if participant.exam_status == ExamStatus.SUBMITTED:
        check_out_status = _status_for_attendance_purpose(contest, participant, ATTENDANCE_EVENT_TYPES["check_out"])

    now = timezone.now()
    global_start_ready = contest.start_time is None or now >= contest.start_time
    attendance_ready = check_in_status in ATTENDANCE_READY_STATUSES
    check_out_ready = check_out_status in ATTENDANCE_READY_STATUSES
    return {
        "attendanceRequired": True,
        "photoPolicy": contest.attendance_photo_policy,
        "requiredPhotoKinds": get_attendance_required_photo_kinds(contest),
        "checkInStatus": check_in_status,
        "checkOutStatus": check_out_status,
        "canCheckIn": participant.exam_status == ExamStatus.NOT_STARTED and not attendance_ready,
        "canStartExam": attendance_ready and global_start_ready,
        "canCheckOut": participant.exam_status == ExamStatus.SUBMITTED and not check_out_ready,
    }


def assert_attendance_allows_start(contest: Contest, participant: ContestParticipant) -> None:
    status = build_attendance_status(contest, participant)
    if status["attendanceRequired"] and not status["canStartExam"]:
        raise AttendanceValidationError("attendance_check_in_required")


def validate_self_scan_credential(
    contest: Contest, purpose: str, token: str, manual_code: str
) -> str:
    """Validate the QR token or manual code and return the credential source label."""
    if contest.attendance_patrol or contest.attendance_proctor_only:
        raise AttendanceValidationError("attendance_not_enabled")
    if token and manual_code:
        raise AttendanceValidationError("attendance_credential_conflict")
    if not token and not manual_code:
        raise AttendanceValidationError("attendance_token_required")
    if manual_code:
        validate_attendance_manual_code(contest, purpose, manual_code)
        return "manual_code"
    validate_attendance_token(contest, purpose, token)
    return "qr_token"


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


def build_participant_attendance_summary(contest: Contest, participant: ContestParticipant) -> dict[str, Any]:
    events = list(
        ExamEvent.objects.filter(
            contest=contest,
            user=participant.user,
            event_type__in=ATTENDANCE_EVENT_PURPOSES.keys(),
        )
        .annotate(
            uploaded_evidence_count=Count(
                "evidence_frames",
                filter=Q(
                    evidence_frames__source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
                    evidence_frames__status=ExamEvidenceFrame.Status.UPLOADED,
                ),
            )
        )
        .order_by("created_at", "id")
    )
    serialized_events = []
    anomalies = set()
    for event in events:
        metadata = event.metadata if isinstance(event.metadata, dict) else {}
        evidence_count = int(getattr(event, "uploaded_evidence_count", 0) or 0)
        mode = str(metadata.get("attendance_mode") or "")
        required_evidence_count = len(get_attendance_required_photo_kinds(contest))
        if (
            mode in {"student_self_scan", "teacher_assisted"}
            and not _staff_confirmed(metadata)
            and evidence_count < required_evidence_count
        ):
            anomalies.add("missing_photo")
        serialized_events.append(
            {
                "eventId": str(event.id),
                "purpose": ATTENDANCE_EVENT_PURPOSES.get(event.event_type, ""),
                "recordedAt": event.created_at.isoformat(),
                "mode": mode,
                "evidenceCount": evidence_count,
                "metadata": metadata,
            }
        )

    status = build_attendance_status(contest, participant)
    if contest.attendance_check_enabled and status["checkInStatus"] == "missing":
        anomalies.add("missing_check_in")
    if participant.exam_status == ExamStatus.SUBMITTED and status["checkOutStatus"] == "missing":
        anomalies.add("missing_check_out")
    return {
        "status": status,
        "events": serialized_events,
        "anomalies": sorted(anomalies),
    }
