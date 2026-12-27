"""Standings and downloadable reports."""
from rest_framework import permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import ContestParticipant, ExamStatus
from ..permissions import IsContestOwnerOrAdmin
from .export_response import export_failure, export_options
from ..services.export_service import (
    build_contest_download_response,
    build_paper_exam_results_csv_response,
    build_student_report_response,
    build_contest_results_csv_response,
)
from ..services.scoreboard import ScoreboardScope, ScoreboardService
from ..services.activity_log import log_contest_activity


class ContestReportsMixin:
    @action(detail=True, methods=['get'])
    def standings(self, request, pk=None):
        """
        Get contest standings (ICPC Style).
        """
        contest = self.get_object()
        view = request.query_params.get("view")
        result = ScoreboardService.calculate(
            contest,
            ScoreboardScope(viewer=request.user, mode=view if view in ("student", "projection") else "scoreboard"),
        )

        return Response({
            'problems': result.problems,
            'standings': result.standings,
        })

    @action(detail=True, methods=['get'])
    def export_results(self, request, pk=None):
        """
        Export contest results as CSV file.
        Only accessible by admins and teachers.
        """
        contest = self.get_object()

        if contest.contest_type == 'paper_exam':
            return build_paper_exam_results_csv_response(contest)

        result = ScoreboardService.calculate(
            contest,
            ScoreboardScope(viewer=request.user, mode="export"),
        )

        return build_contest_results_csv_response(contest, result)

    @action(detail=True, methods=['get'], permission_classes=[IsContestOwnerOrAdmin])
    def download(self, request, pk=None):
        """
        Download contest files in PDF or Markdown format.
        Only accessible by contest owners and admins (contains problem content).
        """
        contest = self.get_object()
        params = request.query_params
        try:
            return build_contest_download_response(
                contest=contest,
                file_format=params.get("file_format", "markdown"),
                layout=params.get("layout", "normal"),
                question_language=params.get("question_language"),
                **export_options(params),
            )
        except Exception as exc:
            return export_failure(exc, "file")

    @action(detail=True, methods=['get'], permission_classes=[IsContestOwnerOrAdmin],
            url_path=r'participants/(?P<user_id>\d+)/report')
    def participant_report(self, request, pk=None, user_id=None):
        """
        Download individual student's exam report as PDF.
        Only accessible by contest owners and admins.
        """
        from apps.users.models import User

        contest = self.get_object()

        # Get the target user
        try:
            target_user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return Response(
                {'error': 'User not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Check if user is a participant
        if not ContestParticipant.objects.filter(contest=contest, user=target_user).exists():
            return Response(
                {'error': 'User is not a participant in this contest'},
                status=status.HTTP_404_NOT_FOUND
            )

        return self._download_report(request, contest, target_user, staff_copy=True)

    @action(detail=True, methods=['get'], permission_classes=[permissions.IsAuthenticated],
            url_path='my_report')
    def my_report(self, request, pk=None):
        """
        Download current user's own exam report as PDF.
        Only accessible after exam submission (exam_status = 'submitted').
        """
        contest = self.get_object()
        user = request.user

        # Check if user is a participant
        try:
            participant = ContestParticipant.objects.get(contest=contest, user=user)
        except ContestParticipant.DoesNotExist:
            return Response(
                {'error': 'You are not a participant in this contest'},
                status=status.HTTP_403_FORBIDDEN
            )

        # Check if exam is submitted
        if participant.exam_status != ExamStatus.SUBMITTED:
            return Response(
                {'error': 'You can only download your report after submitting the exam'},
                status=status.HTTP_403_FORBIDDEN
            )

        if contest.individual_duration_minutes:
            from apps.submissions.models import Submission

            if Submission.objects.filter(
                contest=contest, user=user, status__in=Submission.UNFINISHED_STATUSES
            ).exists():
                return Response({'error': 'Judging in progress'}, status=status.HTTP_409_CONFLICT)

        # Check contest-level export policy
        if not contest.can_download_my_report:
            return Response(
                {'error': 'Results have not been published yet'},
                status=status.HTTP_403_FORBIDDEN
            )

        return self._download_report(request, contest, user, staff_copy=False)

    @staticmethod
    def _download_report(request, contest, user, *, staff_copy):
        # Only the staff endpoint can request an answer key, even after publication.
        try:
            response = build_student_report_response(
                contest=contest,
                user=user,
                **export_options(request.query_params),
                include_grading=staff_copy or contest.report_includes_grading,
                staff_copy=staff_copy,
            )
            if staff_copy:
                log_contest_activity(
                    contest, request.user, 'other',
                    f"Downloaded report for participant {user.username}"
                )
            return response
        except Exception as exc:
            return export_failure(exc, "report")
