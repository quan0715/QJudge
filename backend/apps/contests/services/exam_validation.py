"""
Shared exam operation validation helper.
Extracted from views.py to be used by multiple ExamViewSet mixins.
"""
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from ..models import ContestParticipant, ExamStatus
from ..permissions import can_manage_contest
from .participation import NO_ATTEMPT_MESSAGE, can_change_exam_timing, require_exam_assignment


def reject_password_access(data):
    errors = {
        field: "Contest password access was removed. Use attendance_check_enabled."
        for field in ("requires_password", "password")
        if field in data
    }
    if errors:
        raise ValidationError(errors)


def validate_individual_schedule(data, instance=None):
    from datetime import timedelta

    key = "individual_duration_minutes"
    previous = getattr(instance, key, None)
    minutes = data.get(key, previous)
    switching = instance is not None and (minutes is None) != (previous is None)
    if switching:
        if data.get("contest_type", instance.contest_type) != "coding" or not can_change_exam_timing(instance):
            raise ValidationError({key: "Only coding exams without student attempts can change timing."})
        # The stored end includes the full time allowed for the last starter.
        # Preserve the teacher's visible cutoff on a mode-only PATCH.
        if instance.end_time and "end_time" not in data:
            try:
                data["end_time"] = instance.end_time + timedelta(minutes=(minutes or 0) - (previous or 0))
            except OverflowError:
                raise ValidationError({key: "The resulting end time is out of range."})
    if minutes is None:
        return
    if data.get("contest_type", getattr(instance, "contest_type", None)) != "coding" or minutes < 1:
        raise ValidationError({key: "Individual timing requires a coding exam and positive minutes."})
    start = data.get("start_time", getattr(instance, "start_time", None))
    end = data.get("end_time", getattr(instance, "end_time", None))
    if minutes > 2147483647 or (start and end and end - start <= timedelta(minutes=minutes)):
        raise ValidationError({"end_time": "The last start must be after the opening time."})
    if switching or not instance or instance.status != "published":
        return
    if instance.start_time and timezone.now() >= instance.start_time:
        if (start, end, minutes) != (instance.start_time, instance.end_time, previous) or data.get("status") == "draft":
            raise ValidationError({key: "An open individual exam cannot be rescheduled."})


def assert_exam_window_open(contest):
    """Layers 1 and 2: the contest is published and inside its time window."""
    if contest.status != 'published':
        raise PermissionDenied('Contest is not published.')

    now = timezone.now()
    if contest.start_time and now < contest.start_time:
        raise ValidationError('Contest has not started yet. Please wait until the start time.')
    if contest.end_time and now >= contest.end_time:
        raise ValidationError('Contest has ended.')


def validate_exam_operation(contest, user, require_in_progress=False, allow_admin_bypass=True, *, lock_participant=False):
    """
    3-layer permission check for exam operations.

    Layer 1: Contest status (must be published)
    Layer 2: Time range (must be within start_time ~ end_time)
    Layer 3: Participant status (must be registered, optionally in_progress)

    Returns the participant when validation passes, or ``None`` for managers
    using the admin bypass without a participant row.

    Raises DRF exceptions instead of constructing Response objects; views own
    HTTP response serialization.
    """
    # Autosave already holds shared schedule locks. Wait for an in-flight
    # hand-in before reading the status and checking the clock.
    participants = ContestParticipant.objects
    if lock_participant:
        participants = participants.select_for_update()

    # Manager bypass for Layer 1 and 2 (platform_admin / owner / co_owner)
    if allow_admin_bypass and can_manage_contest(user, contest):
        try:
            participant = participants.get(contest=contest, user=user)
            return participant
        except ContestParticipant.DoesNotExist:
            # Managers don't need to be registered
            return None

    require_exam_assignment(contest, user)
    if not lock_participant:
        assert_exam_window_open(contest)

    # Layer 3: Participant status
    try:
        participant = participants.get(contest=contest, user=user)
    except ContestParticipant.DoesNotExist:
        raise ValidationError(NO_ATTEMPT_MESSAGE)

    if lock_participant:
        assert_exam_window_open(contest)
    if require_in_progress and participant.exam_status != ExamStatus.IN_PROGRESS:
        raise ValidationError('Exam is not in progress.')

    return participant
