"""ExamLifecycleMixin + composed ExamViewSet."""
from django.utils import timezone
from django.db import transaction
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from ..models import (
    Contest,
    ContestParticipant,
    ExamStatus,
)
from ..services.anti_cheat_session import (
    blacklist_other_tokens,
    build_device_conflict_payload,
    clear_exam_allowed_jti,
    get_device_id,
    get_refresh_jti,
    get_token_jti,
    set_active_session,
)
from ..services.integrity_presence import clear_checkpoint
from ..services.integrity_sessions import prepare_integrity_session
from ..services.precheck_record import record_precheck_passed
from ..services.exam_submission import finalize_submission
from ..services.exam_schedule import lock_exam_runs
from ..services.exam_validation import assert_exam_window_open
from ..services.participation import ensure_candidate_participant, get_contest_classroom
from apps.classrooms.permissions import get_user_role_in_classroom
from ..services.attendance import (
    AttendanceValidationError,
    assert_attendance_allows_start,
    build_attendance_error_payload,
)
from ..services.activity_log import log_contest_activity
from .exam_events import ExamEventsMixin
from .exam_anticheat import ExamAnticheatMixin
from .exam_evidence import ExamEvidenceMixin
from .exam_integrity import ExamIntegrityMixin
from .exam_live import ExamLiveMixin
from .exam_validation_response import (
    exam_operation_error_response,
    validate_exam_operation_for_view,
)
from ..services.participation import NO_ATTEMPT_MESSAGE


def _started_response(contest, participant, status_label):
    payload = {"status": status_label, "exam_status": ExamStatus.IN_PROGRESS}
    if contest.individual_duration_minutes:
        payload["deadline_at"] = contest.candidate_deadline(participant.started_at)
    return Response(payload)


class ExamLifecycleMixin:
    """Mixin for exam start/end lifecycle."""

    @action(detail=False, methods=['post'], url_path='start')
    @transaction.atomic
    def start_exam(self, request, contest_pk=None):
        """
        Signal that user is starting the exam (entering full screen).
        """
        contest = get_object_or_404(Contest.objects.select_for_update(), id=contest_pk)
        lock_exam_runs(contest.pk)

        # Starting is where the attempt record comes into existence: there is no
        # registration step. Membership and assignment determine eligibility. Check the
        # window first so a closed contest never gains attempt rows.
        try:
            assert_exam_window_open(contest)
            if contest.individual_duration_minutes:
                started = contest.registrations.filter(user=request.user).values_list("started_at", flat=True).first()
                if timezone.now() >= contest.candidate_deadline(started):
                    raise ValidationError("The time to start or resume this exam has expired.")
            participant = ensure_candidate_participant(contest, request.user)
        except APIException as exc:
            return exam_operation_error_response(exc)

        # Check if locked
        if participant.exam_status == ExamStatus.LOCKED:
            return Response(
                {'error': 'You have been locked out of this contest.'},
                status=status.HTTP_403_FORBIDDEN
            )

        conflict_response = self._ensure_active_device_session(contest, participant, request)
        if conflict_response:
            return conflict_response

        try:
            assert_attendance_allows_start(contest, participant)
        except AttendanceValidationError as exc:
            return Response(
                build_attendance_error_payload(exc.code),
                status=status.HTTP_403_FORBIDDEN,
            )

        with transaction.atomic():
            contest = Contest.objects.select_for_update().get(pk=contest.pk)
            integrity_run = prepare_integrity_session(
                contest.id, actor_id=contest.owner_id
            )
            participant = ContestParticipant.objects.select_for_update().get(
                pk=participant.pk,
            )

            start_now = timezone.now() if contest.individual_duration_minutes else None
            if contest.individual_duration_minutes and start_now >= contest.candidate_deadline(participant.started_at):
                raise ValidationError("Exam window closed.")

            # Check if already submitted
            if participant.exam_status == ExamStatus.SUBMITTED:
                if contest.allow_multiple_joins:
                    # Re-entry keeps historical violations as the backend source of truth.
                    participant.exam_status = ExamStatus.IN_PROGRESS
                    from ..services.integrity_upload_grants import rotate_integrity_attempt
                    participant.left_at = None
                    participant.submit_reason = ""
                    participant.save(update_fields=["exam_status", "left_at", "submit_reason", rotate_integrity_attempt(participant)])
                else:
                    return Response(
                        {'error': 'You have already finished this exam.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

            # Past every rejection path, so a refused start leaves no record.
            # The pre-check gate itself lives in the browser; this is the only
            # durable trace that a start/resume went through pre-check at all.
            if contest.cheat_detection_enabled:
                record_precheck_passed(
                    participant=participant,
                    payload=request.data.get("precheck"),
                    integrity_run=integrity_run,
                    client_occurred_at_ms=request.data.get(
                        "precheck_client_occurred_at_ms"
                    ),
                )

            # Handle resume from paused state
            if participant.exam_status == ExamStatus.PAUSED:
                participant.exam_status = ExamStatus.IN_PROGRESS
                participant.save(update_fields=["exam_status"])
                # Log activity
                log_contest_activity(
                    contest,
                    request.user,
                    'resume_exam',
                    "Resumed exam"
                )
                return _started_response(contest, participant, "resumed")

            # Start exam for user if not already started
            if not participant.started_at and participant.exam_status != ExamStatus.SUBMITTED:
                participant.started_at = start_now or timezone.now()
                participant.exam_status = ExamStatus.IN_PROGRESS
                classroom = get_contest_classroom(contest)
                if classroom and participant.started_as_student is not True:
                    participant.started_as_student = get_user_role_in_classroom(request.user, classroom) == "member"
                participant.save(update_fields=["started_at", "exam_status", "started_as_student"])

                # Log activity
                log_contest_activity(
                    contest,
                    request.user,
                    'start_exam',
                    "Started exam"
                )

        set_active_session(contest, participant, request, get_device_id(request))

        # Part A: blacklist other devices' JWT tokens
        if getattr(contest, "cheat_detection_enabled", False):
            jti = get_token_jti(request)
            if jti:
                bl_count = blacklist_other_tokens(
                    request.user,
                    contest_id=contest.id,
                    access_jti=jti,
                    refresh_jti=get_refresh_jti(request),
                )
                if bl_count:
                    log_contest_activity(
                        contest,
                        request.user,
                        "other_devices_logged_out",
                        f"Logged out {bl_count} other device session(s)",
                    )

        return _started_response(contest, participant, "started")

    @action(detail=False, methods=['post'], url_path='end')
    @transaction.atomic
    def end_exam(self, request, contest_pk=None):
        """
        User manually finishes the exam.
        Allowed in: in_progress, locked, paused states.
        """
        contest = get_object_or_404(Contest.objects.select_for_update(), id=contest_pk)
        lock_exam_runs(contest.pk)

        # Don't require in_progress - allow submission from in_progress, locked, or paused
        participant, error_response = validate_exam_operation_for_view(
            contest, request.user, require_in_progress=False
        )
        if error_response is not None:
            return error_response
        if participant is None:
            return Response({'error': NO_ATTEMPT_MESSAGE}, status=status.HTTP_400_BAD_REQUEST)

        participant = ContestParticipant.objects.select_for_update().get(pk=participant.pk)
        if participant.exam_status == ExamStatus.SUBMITTED:
            return Response({
                'status': 'finished',
                'exam_status': ExamStatus.SUBMITTED,
                'submit_reason': participant.submit_reason,
                'violation_count': participant.violation_count,
                'already_submitted': True,
            })

        submittable_states = [
            ExamStatus.IN_PROGRESS,
            ExamStatus.LOCKED,
            ExamStatus.PAUSED,
        ]
        if participant.exam_status not in submittable_states:
            return Response(
                {'error': f'Cannot submit exam in current state: {participant.exam_status}'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not participant.started_at:
            return Response(
                {'error': 'You have not started the exam yet'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Submission remains non-blocking. The shared device guard records any
        # mismatch as an activity audit, not as an anti-cheat timeline event.
        build_device_conflict_payload(contest, participant, request)

        submit_reason = str(request.data.get('submit_reason') or "Submitted exam").strip()
        finalize_submission(
            participant,
            submit_reason=submit_reason,
            upload_session_id=str(request.data.get("upload_session_id") or ""),
            source_module=str(request.data.get("source_module") or ""),
            activity_user=request.user,
            activity_action_type="end_exam",
            activity_details=submit_reason,
        )
        clear_checkpoint(contest.id, request.user.id)

        # Release JTI pin so other devices can work normally again
        if getattr(contest, "cheat_detection_enabled", False):
            clear_exam_allowed_jti(request.user.id, contest_id=contest.id)

        return Response({
            'status': 'finished',
            'exam_status': ExamStatus.SUBMITTED,
            'submit_reason': submit_reason,
            'violation_count': participant.violation_count,
            'already_submitted': False,
        })


class ExamViewSet(
    ExamLifecycleMixin,
    ExamEventsMixin,
    ExamAnticheatMixin,
    ExamEvidenceMixin,
    ExamLiveMixin,
    ExamIntegrityMixin,
    viewsets.GenericViewSet,
):
    """Composed ExamViewSet — all actions preserved, URL unchanged."""
    permission_classes = [permissions.IsAuthenticated]
    MONITORED_STATUSES = {ExamStatus.IN_PROGRESS, ExamStatus.PAUSED, ExamStatus.LOCKED}
