"""
Submission finalization helpers for exam anti-cheat flows.
"""
from __future__ import annotations

from typing import TYPE_CHECKING
import logging

from django.db import transaction
from django.utils import timezone

from apps.contests.models import ExamStatus

from .activity_log import log_contest_activity
from .grade_history import capture_submission
from .submission_email import pending_recipient_hash, queue_submission_email
from .anti_cheat_session import clear_active_session, clear_exam_allowed_jti

if TYPE_CHECKING:
    from apps.contests.models import ContestParticipant
    from apps.users.models import User

VALID_SOURCE_MODULES = ("screen_share", "webcam", "attendance")


def normalize_upload_session_id(upload_session_id: str | None) -> str:
    value = str(upload_session_id or "").strip()
    return value or "default"


def normalize_source_module(source_module: str | None) -> str:
    value = str(source_module or "").strip().lower()
    if value not in VALID_SOURCE_MODULES:
        return "screen_share"
    return value


@transaction.atomic
def finalize_submission(
    participant: "ContestParticipant",
    *,
    submit_reason: str,
    upload_session_id: str | None = None,
    source_module: str | None = None,
    activity_user: "User | None" = None,
    activity_action_type: str | None = None,
    activity_details: str = "",
) -> str:
    """Finalize participant submission in a single idempotent flow."""
    session_id = normalize_upload_session_id(upload_session_id)

    update_fields: list[str] = []
    now = timezone.now()
    if participant.exam_status != ExamStatus.SUBMITTED:
        participant.exam_status = ExamStatus.SUBMITTED
        update_fields.append("exam_status")
        if participant.contest.contest_type == "coding":
            participant.pending_report_hash = pending_recipient_hash(participant)
            update_fields.append("pending_report_hash")
    if participant.left_at is None:
        # The reconciler may run after the deadline. Never count its delay as exam time.
        if participant.started_at and participant.contest.individual_duration_minutes:
            now = min(now, participant.contest.candidate_deadline(participant.started_at))
        participant.left_at = now
        update_fields.append("left_at")
    if submit_reason and participant.submit_reason != submit_reason:
        participant.submit_reason = submit_reason
        update_fields.append("submit_reason")
    if update_fields:
        participant.save(update_fields=update_fields)

    if "exam_status" in update_fields and participant.contest.contest_type != "coding":
        capture_submission(participant)
        queue_submission_email(participant)

    # Optional upload preparation cannot roll back an accepted answer. A nested
    # savepoint in the helper also prevents a database error poisoning our caller.
    try:
        from .integrity_upload_grants import prepare_upload_grant
        prepare_upload_grant(participant, submitted_at=participant.left_at)
    except Exception:
        logging.getLogger(__name__).warning("integrity_upload_grant_unavailable participant_id=%s", participant.pk)
    clear_active_session(participant.contest_id, participant.user_id)
    # Release JTI pin so other devices can work normally after exam ends
    clear_exam_allowed_jti(participant.user_id, contest_id=participant.contest_id)

    if activity_user and activity_action_type:
        log_contest_activity(
            contest=participant.contest,
            user=activity_user,
            action_type=activity_action_type,
            details=activity_details,
        )

    return session_id
