"""Roster and exam attempt management."""
from django.contrib.auth import get_user_model
from rest_framework import permissions, serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from ..models import ContestParticipant, ExamStatus
from ..serializers import ContestParticipantSerializer
from ..permissions import IsContestOwnerOrAdmin
from ..services.participant_state import (
    admin_update_participant,
    grant_coding_retake,
    reopen_participant_exam,
    unlock_participant as unlock_contest_participant,
)
from ..services.exam_scoring import ExamScoringService
from ..services.participant_dashboard import build_participant_dashboard
from ..services.live_monitoring_presence import (
    current_live_run,
    empty_live_snapshot,
    get_live_snapshot,
)
from ..services.participation import roster_user_ids


class PracticeRetakeSerializer(serializers.Serializer):
    attempt_id = serializers.UUIDField()


class GrantRetakeSerializer(PracticeRetakeSerializer):
    user_id = serializers.IntegerField(min_value=1)


class ContestParticipantsMixin:
    @action(detail=True, methods=['get'], permission_classes=[IsContestOwnerOrAdmin])
    def participants(self, request, pk=None):
        """
        Get all participants for this contest (Teacher view).
        Includes total_score_annotated to avoid N+1 queries.
        """
        from django.db.models import Max
        from apps.submissions.models import Submission

        contest = self.get_object()

        # The roster includes assigned students even before they have an
        # attempt record: a student who has not checked in or started yet has
        # no row. Present them as an unsaved not_started row so the teacher
        # can see who has not shown up, without a second response shape.
        roster_ids = roster_user_ids(contest)
        existing = {
            participant.user_id: participant
            for participant in ContestParticipant.objects.filter(
                contest=contest, user_id__in=roster_ids,
            ).select_related('user', 'user__profile')
        }
        not_yet_started = [
            ContestParticipant(contest=contest, user=user)
            for user in get_user_model().objects.filter(
                id__in=[uid for uid in roster_ids if uid not in existing],
            ).select_related('profile')
        ]
        participants = sorted(
            [*existing.values(), *not_yet_started],
            key=lambda participant: participant.user_id,
        )

        if contest.contest_type == 'paper_exam':
            # Paper exam: totals are derived from the answers and the score
            # policies on every read; unsaved not-started rows have none.
            participant_totals = ExamScoringService(contest).get_participant_totals(
                [p.id for p in existing.values()],
            )
            user_totals: dict = {
                p.user_id: participant_totals[p.id]
                for p in existing.values()
            }
        else:
            # Coding contest: best submission score per (user, problem)
            best_scores = Submission.objects.filter(
                contest=contest,
            ).values('user_id', 'problem_id').annotate(best=Max('score'))

            user_totals = {}
            for row in best_scores:
                uid = row['user_id']
                user_totals[uid] = user_totals.get(uid, 0) + (row['best'] or 0)

        for p in participants:
            p.total_score_annotated = user_totals.get(p.user_id, 0)

        user_ids = [p.user_id for p in participants]
        if user_ids:
            from apps.contests.services.integrity_presence import get_last_checkpoints

            checkpoints = get_last_checkpoints(contest.id, user_ids)
            for p in participants:
                p._last_checkpoint_cached = checkpoints.get(p.user_id)

        live_run = current_live_run(contest)
        live_snapshot = (
            get_live_snapshot(contest, live_run)
            if live_run is not None
            else empty_live_snapshot(status="unavailable")
        )
        if contest.seating_enabled or contest.attendance_check_enabled:
            from ..services.attendance import roster_attendance_states
            attendance = roster_attendance_states(contest, participants)
            default = "missing" if contest.attendance_check_enabled else "not_required"
            for participant in participants:
                participant.check_in_state = attendance.get((participant.user_id, "check_in"), default)
                participant.check_out_state = attendance.get((participant.user_id, "check_out"), default)
        serializer = ContestParticipantSerializer(
            participants,
            many=True,
            context={"live_monitoring_snapshot": live_snapshot},
        )
        return Response(serializer.data)

    @action(
        detail=True,
        methods=['get'],
        permission_classes=[IsContestOwnerOrAdmin],
        url_path=r'participants/(?P<user_id>\d+)/dashboard',
    )
    def participant_dashboard(self, request, pk=None, user_id=None):
        """Return the admin dashboard payload for a single participant."""
        contest = self.get_object()
        try:
            participant = ContestParticipant.objects.select_related(
                'user',
                'user__profile',
                'contest',
            ).get(contest=contest, user_id=user_id)
        except ContestParticipant.DoesNotExist:
            return Response(
                {'error': 'Participant not found'},
                status=status.HTTP_404_NOT_FOUND,
            )

        live_run = current_live_run(contest)
        live_snapshot = (
            get_live_snapshot(contest, live_run)
            if live_run is not None
            else empty_live_snapshot(status="unavailable")
        )
        return Response(
            build_participant_dashboard(
                contest,
                participant,
                live_snapshot=live_snapshot,
            )
        )

    @action(detail=True, methods=['post'], permission_classes=[IsContestOwnerOrAdmin], url_path='unlock_participant')
    def unlock_participant(self, request, pk=None):
        """
        Unlock a participant.
        """
        contest = self.get_object()
        user_id = request.data.get('user_id')

        try:
            participant = ContestParticipant.objects.get(contest=contest, user_id=user_id)
            unlock_contest_participant(
                participant,
                activity_user=request.user,
                activity_details=f"Unlocked participant {participant.user.username}",
            )

            return Response({'status': 'unlocked'})
        except ContestParticipant.DoesNotExist:
            raise NotFound('Participant not found')

    @action(detail=True, methods=['patch'], permission_classes=[IsContestOwnerOrAdmin], url_path='update_participant')
    def update_participant(self, request, pk=None):
        """
        Update a participant's status (lock, finished exam, etc.).
        """
        contest = self.get_object()
        user_id = request.data.get('user_id')

        try:
            participant = ContestParticipant.objects.get(contest=contest, user_id=user_id)

            participant = admin_update_participant(
                participant,
                exam_status=request.data.get('exam_status'),
                lock_reason=request.data.get('lock_reason'),
                activity_user=request.user,
                activity_details=f"Updated participant {participant.user.username}: {request.data}",
            )

            return Response({'status': 'updated', 'exam_status': participant.exam_status})
        except ContestParticipant.DoesNotExist:
            raise NotFound('Participant not found')

    @action(detail=True, methods=['post'], permission_classes=[IsContestOwnerOrAdmin], url_path='reopen_exam')
    def reopen_exam(self, request, pk=None):
        """
        Admin reopens a submitted exam, allowing student to continue.
        """
        contest = self.get_object()
        user_id = request.data.get('user_id')

        try:
            participant = ContestParticipant.objects.get(contest=contest, user_id=user_id)

            reopen_participant_exam(
                participant,
                activity_user=request.user,
                activity_details=f"Reopened exam for {participant.user.username}",
            )

            return Response({'status': 'reopened', 'exam_status': ExamStatus.PAUSED})
        except ContestParticipant.DoesNotExist:
            raise NotFound('Participant not found')

    @action(detail=True, methods=["post"], permission_classes=[IsContestOwnerOrAdmin], url_path="grant_retake")
    def grant_retake(self, request, pk=None):
        contest = self.get_object()
        body = GrantRetakeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            participant = contest.registrations.get(user_id=body.validated_data["user_id"])
        except ContestParticipant.DoesNotExist:
            raise NotFound("Participant not found")
        updated = grant_coding_retake(
            participant, activity_user=request.user, expected_attempt=body.validated_data["attempt_id"],
        )
        return Response({"exam_status": updated.exam_status})

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated], url_path="practice_retake")
    def practice_retake(self, request, pk=None):
        contest = self.get_object()
        body = PracticeRetakeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        participant = contest.registrations.filter(user=request.user).first()
        if not participant:
            raise NotFound("Participant not found")
        updated = grant_coding_retake(
            participant, activity_user=request.user, expected_attempt=body.validated_data["attempt_id"],
            self_service=True,
        )
        return Response({"exam_status": updated.exam_status})
