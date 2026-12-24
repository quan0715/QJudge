"""Participant state transitions shared by contest read/admin flows."""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.contests.models import (
    CodingRetake,
    Contest,
    ContestParticipant,
    ExamAnswer,
    ExamEvent,
    ExamEvidenceFrame,
    ExamStatus,
    IntegrityUploadGrant,
    PracticeRetakePolicy,
)

from .activity_log import log_contest_activity
from .anti_cheat_session import (
    clear_active_session,
    clear_exam_allowed_jti,
)
from .exam_validation import assert_exam_window_open
from .integrity_presence import clear_checkpoint

ACTIVE_EXAM_STATUSES = {
    ExamStatus.IN_PROGRESS,
    ExamStatus.PAUSED,
    ExamStatus.LOCKED,
}


def can_reopen_exam(contest, participant):
    if participant.exam_status != ExamStatus.SUBMITTED:
        return False
    try:
        assert_exam_window_open(contest)
    except (PermissionDenied, ValidationError):
        return False
    deadline = contest.candidate_deadline(participant.started_at)
    return deadline is None or timezone.now() < deadline


def _prepare_reopen(participant):
    from .integrity_upload_grants import rotate_integrity_attempt

    if not can_reopen_exam(participant.contest, participant):
        raise ValidationError("Only a submitted exam within its time window can be reopened.")
    participant.left_at, participant.submit_reason = None, ""
    return [rotate_integrity_attempt(participant), "left_at", "submit_reason"]


@transaction.atomic
def unlock_participant(
    participant: ContestParticipant,
    *,
    activity_user=None,
    activity_details: str,
) -> ContestParticipant:
    """Reset a locked participant back to the paused state."""
    participant = _lock_attempt_transition(participant)
    if participant.exam_status != ExamStatus.LOCKED:
        raise ValidationError("Only a locked exam can be unlocked.")
    participant.exam_status = ExamStatus.PAUSED
    participant.locked_at = None
    participant.lock_reason = ""
    participant.save(
        update_fields=["exam_status", "locked_at", "lock_reason"]
    )

    if activity_user:
        log_contest_activity(
            contest=participant.contest,
            user=activity_user,
            action_type="unlock_user",
            details=activity_details,
        )

    return participant


def _clear_lock_metadata(participant: ContestParticipant) -> list[str]:
    """Clear lock-related fields and return the list of changed field names."""
    changed = []
    if participant.locked_at is not None:
        participant.locked_at = None
        changed.append("locked_at")
    if participant.lock_reason:
        participant.lock_reason = ""
        changed.append("lock_reason")
    return changed


def _clear_attempt_metadata(participant: ContestParticipant) -> list[str]:
    """Clear lifecycle fields when resetting to not_started-like states."""
    from .integrity_upload_grants import rotate_integrity_attempt
    changed = [rotate_integrity_attempt(participant)]
    if participant.started_at is not None:
        participant.started_at = None
        changed.append("started_at")
    if participant.left_at is not None:
        participant.left_at = None
        changed.append("left_at")
    if participant.submit_reason:
        participant.submit_reason = ""
        changed.append("submit_reason")
    return changed


def _lock_attempt_transition(participant):
    from .exam_schedule import lock_exam_runs
    contest = Contest.objects.select_for_update().get(pk=participant.contest_id)
    lock_exam_runs(participant.contest_id)
    locked = ContestParticipant.objects.select_for_update().get(pk=participant.pk)
    locked.contest = contest
    return locked


@transaction.atomic
def admin_update_participant(
    participant: ContestParticipant,
    *,
    exam_status: str | None = None,
    lock_reason: str | None = None,
    activity_user,
    activity_details: str,
) -> ContestParticipant:
    """Admin-driven participant field update with consistent lock metadata cleanup."""
    participant = _lock_attempt_transition(participant)
    update_fields: list[str] = []

    if exam_status is not None:
        if participant.exam_status == ExamStatus.SUBMITTED and exam_status in ACTIVE_EXAM_STATUSES:
            update_fields.extend(_prepare_reopen(participant))
        if exam_status == ExamStatus.SUBMITTED and participant.exam_status != ExamStatus.SUBMITTED:
            participant.left_at = timezone.now()
            update_fields.append("left_at")
        participant.exam_status = exam_status
        update_fields.append("exam_status")
        # If transitioning away from a locked state, clear lock metadata
        if exam_status != ExamStatus.LOCKED:
            update_fields.extend(_clear_lock_metadata(participant))
        if exam_status == ExamStatus.NOT_STARTED:
            update_fields.extend(_clear_attempt_metadata(participant))

    if lock_reason is not None:
        participant.lock_reason = lock_reason
        update_fields.append("lock_reason")

    if update_fields:
        participant.save(update_fields=update_fields)
        if exam_status is not None and exam_status not in ACTIVE_EXAM_STATUSES:
            clear_active_session(participant.contest_id, participant.user_id)
            clear_checkpoint(participant.contest_id, participant.user_id)
            clear_exam_allowed_jti(participant.user_id, contest_id=participant.contest_id)

    log_contest_activity(
        contest=participant.contest,
        user=activity_user,
        action_type="update_participant",
        details=activity_details,
    )

    return participant


@transaction.atomic
def reopen_participant_exam(
    participant: ContestParticipant,
    *,
    activity_user,
    activity_details: str,
) -> ContestParticipant:
    """Reopen a submitted exam back to PAUSED so the student can continue."""
    participant = _lock_attempt_transition(participant)
    update_fields = ["exam_status", *_prepare_reopen(participant)]
    participant.exam_status = ExamStatus.PAUSED
    update_fields.extend(_clear_lock_metadata(participant))
    participant.save(update_fields=update_fields)

    log_contest_activity(
        contest=participant.contest,
        user=activity_user,
        action_type="reopen_exam",
        details=activity_details,
    )

    return participant


def can_grant_retake(contest, participant):
    """A new personal clock must fit before the global end, even after an early hand-in."""
    from apps.submissions.models import Submission
    from .participation import is_contest_candidate

    if not (
        contest.contest_type == "coding" and contest.individual_duration_minutes
        and contest.end_time and participant.exam_status == ExamStatus.SUBMITTED
        and participant.started_at and participant.left_at and participant.started_as_student
    ):
        return False
    try:
        assert_exam_window_open(contest)
    except (PermissionDenied, ValidationError):
        return False
    return (
        timezone.now() < contest.candidate_deadline(None)
        and participant.user.is_active and is_contest_candidate(participant.user, contest)
        and not IntegrityUploadGrant.objects.filter(
            participant=participant, attempt_id=participant.integrity_attempt_id,
            revoked_at__isnull=True, completed_at__isnull=True, accept_until__gt=timezone.now(),
        ).exists()
        and not Submission.objects.filter(
            user_id=participant.user_id, contest=contest, status__in=Submission.UNFINISHED_STATUSES,
        ).exists()
    )


def practice_retake_enabled(contest):
    return bool(
        contest.individual_duration_minutes and contest.allow_multiple_joins
        and PracticeRetakePolicy.objects.filter(contest=contest).exists()
    )


@transaction.atomic
def grant_coding_retake(participant, *, activity_user, expected_attempt, self_service=False):
    """Detach the completed work from live grading. Only exam/start starts the next clock."""
    from apps.submissions.models import Submission
    from ..permissions import can_manage_contest

    participant = _lock_attempt_transition(participant)
    contest = participant.contest
    if self_service:
        if activity_user.pk != participant.user_id or not practice_retake_enabled(contest):
            raise PermissionDenied()
    elif not can_manage_contest(activity_user, contest):
        raise PermissionDenied()
    if expected_attempt != participant.integrity_attempt_id or not can_grant_retake(contest, participant):
        raise ValidationError("This attempt is no longer eligible for a retake.")
    if ExamAnswer.objects.filter(participant=participant).exists():
        raise ValidationError("Cannot grant a coding retake for a paper attempt.")

    CodingRetake.objects.create(
        participant=participant, attempt_id=expected_attempt, granted_by=activity_user,
        started_at=participant.started_at, submitted_at=participant.left_at,
        submit_reason=participant.submit_reason, violation_count=participant.violation_count,
    )
    target = dict(contest_id=contest.pk, user_id=participant.user_id)
    Submission.objects.filter(**target).update(archived_attempt_id=expected_attempt)
    ExamEvent.objects.filter(**target).update(archived_attempt_id=expected_attempt)
    fields = _clear_attempt_metadata(participant) + _clear_lock_metadata(participant)
    participant.exam_status = ExamStatus.NOT_STARTED
    participant.violation_count = 0
    participant.pending_report_hash = None
    participant.save(update_fields=fields + ["exam_status", "violation_count", "pending_report_hash"])
    log_contest_activity(
        contest=contest, user=activity_user, action_type="update_participant",
        details=f"Granted coding retake for {participant.user.username}, archived attempt {expected_attempt}",
    )
    clear_active_session(contest.pk, participant.user_id)
    clear_checkpoint(contest.pk, participant.user_id)
    clear_exam_allowed_jti(participant.user_id, contest_id=contest.pk)
    return participant


def reset_participant_exam_record(
    participant: ContestParticipant,
    *,
    activity_user,
    activity_details: str,
) -> dict:
    """Reset one participant's attempt data while keeping the participant row."""
    from apps.submissions.models import Submission

    with transaction.atomic():
        participant = _lock_attempt_transition(participant)
        answer_qs = ExamAnswer.objects.filter(participant=participant)
        deleted_answers = answer_qs.count()
        answer_qs.delete()

        submission_qs = Submission.objects.filter(
            contest=participant.contest,
            user=participant.user,
        )
        deleted_submissions = submission_qs.count()
        submission_qs.delete()

        event_qs = ExamEvent.objects.filter(
            contest=participant.contest,
            user=participant.user,
        )
        deleted_events = event_qs.count()
        deleted_evidence = ExamEvidenceFrame.objects.filter(
            contest=participant.contest,
            user=participant.user,
            exam_event__in=event_qs,
        ).count()
        event_qs.delete()

        from .integrity_upload_grants import rotate_integrity_attempt
        rotate_integrity_attempt(participant)
        participant.exam_status = ExamStatus.NOT_STARTED
        participant.started_at = None
        participant.left_at = None
        participant.locked_at = None
        participant.lock_reason = ""
        participant.violation_count = 0
        participant.submit_reason = ""
        participant.save(
            update_fields=[
                "exam_status",
                "started_at",
                "left_at",
                "locked_at",
                "lock_reason",
                "violation_count",
                "submit_reason",
                "integrity_attempt_id",
            ]
        )

        log_contest_activity(
            contest=participant.contest,
            user=activity_user,
            action_type="reset_exam_record",
            details=activity_details,
        )

    clear_active_session(participant.contest_id, participant.user_id)
    clear_checkpoint(participant.contest_id, participant.user_id)
    clear_exam_allowed_jti(participant.user_id, contest_id=participant.contest_id)

    return {
        "deleted_answers": deleted_answers,
        "deleted_submissions": deleted_submissions,
        "deleted_events": deleted_events,
        "deleted_evidence": deleted_evidence,
    }
