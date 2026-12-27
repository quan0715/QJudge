"""Compute attendance status from events and evidence."""
from __future__ import annotations

from typing import Any

from django.db.models import Count, Q
from django.utils import timezone

from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamEvent,
    ExamEvidenceFrame,
    ExamStatus,
)

from .attendance_policy import (
    ATTENDANCE_EVENT_TYPES,
    ATTENDANCE_EVENT_PURPOSES,
    ATTENDANCE_READY_STATUSES,
    ATTENDANCE_PHOTO_KIND_BY_POLICY,
    AttendanceErrorCode,
    AttendanceValidationError,
)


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
