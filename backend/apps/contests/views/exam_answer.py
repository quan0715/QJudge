"""ExamAnswerViewSet — student answer submission and TA grading."""
import json

from django.core.cache import cache
from django.db import transaction
from django.db.models import Exists, OuterRef
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from apps.core.api.envelope import contract_error_response, envelope
from apps.core.api.response_contract import JSONContractMixin

from ..models import (
    Contest,
    ContestParticipant,
    ExamQuestion,
    ExamAnswer,
    ExamBatchGradeWrite,
    ExamStatus,
    ExamQuestionAnswerFormat,
)
from ..serializers import (
    ExamAnswerSerializer,
    ExamAnswerDetailSerializer,
    ExamAnswerGradingSerializer,
    ExamResultSerializer,
    ExamAnswerSubmitSerializer,
)
from ..services.exam_answer_dashboard import (
    build_paper_dashboard_summary,
    build_question_detail,
    invalidate_question_detail,
    question_detail_key,
)
from ..services.coding_result_summary import build_coding_dashboard_summary
from ..services.exam_scoring import ExamScoringService
from ..services.question_kinds import SUBJECTIVE_QUESTION_TYPES, parse_kind_filter
from ..permissions import can_manage_contest
from ..services.open_answer_document import (
    serialize_open_answer_document,
    validate_open_answer_document,
)
from ..services.exam_validation import validate_exam_operation
from ..services.anti_cheat_session import build_device_conflict_payload
from ..services.participation import NO_ATTEMPT_MESSAGE, require_exam_assignment
from .exam_grading_unit import ExamGradingUnitMixin
from .exam_grades import ExamGradeMixin


def save_locked_answer(participant, question, answer):
    """The participant lock serializes first inserts; protect concurrent grading too."""
    row = ExamAnswer.objects.select_for_update().filter(participant=participant, question=question).first()
    created = row is None
    if created:
        row = ExamAnswer(participant=participant, question=question)
    else:
        row.question = question
    row.answer = answer
    row.auto_grade()
    row.save()
    return row, created


class ExamAnswerViewSet(
    JSONContractMixin,
    ExamGradeMixin,
    ExamGradingUnitMixin,
    viewsets.GenericViewSet,
):
    """
    ViewSet for exam answer operations.
    Students submit/retrieve answers; TAs grade answers and view results.
    """
    permission_classes = [permissions.IsAuthenticated]

    json_contract_actions = frozenset({
        "submit_answer", "my_answers", "all_answers", "results", "dashboard_summary",
        "question_detail", "grade_answer", "ungrade_answer", "batch_grade", "batch_writes",
        "grading_unit", "grading_progress",
    })

    @staticmethod
    def _device_conflict(contest, participant, request):
        conflict = build_device_conflict_payload(contest, participant, request)
        if conflict:
            return contract_error_response(
                request, conflict.pop("code"), conflict.pop("message"), status=409, details=conflict,
            )

    def _get_contest(self, contest_pk):
        contest = get_object_or_404(Contest, pk=contest_pk)
        require_exam_assignment(contest, self.request.user)
        return contest

    @action(detail=False, methods=['post'], url_path='submit')
    def submit_answer(self, request, contest_pk=None):
        """Submit or update a single answer (auto-save)."""
        contest = self._get_contest(contest_pk)
        participant = validate_exam_operation(
            contest, request.user, require_in_progress=True
        )
        if participant is None:
            raise ValidationError(NO_ATTEMPT_MESSAGE)
        conflict = self._device_conflict(contest, participant, request)
        if conflict is not None:
            return conflict

        serializer = ExamAnswerSubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        question_id = serializer.validated_data['question_id']
        answer = serializer.validated_data['answer']

        with transaction.atomic():
            # Independent students can save concurrently. Schedule changes still
            # take an exclusive lock before the per-attempt lock and recheck.
            from ..services.exam_schedule import share_exam_lock
            contest = share_exam_lock(contest.pk)
            participant = validate_exam_operation(
                contest, request.user, require_in_progress=True, lock_participant=True
            )
            if participant is None:
                raise ValidationError(NO_ATTEMPT_MESSAGE)
            question = get_object_or_404(ExamQuestion, id=question_id, contest=contest)

            if question.answer_format == ExamQuestionAnswerFormat.OPEN_DOCUMENT or "document" in answer:
                if question.question_type not in SUBJECTIVE_QUESTION_TYPES:
                    raise ValidationError({'answer': ['document is only supported for subjective questions']})
                document = answer.get('document')
                validate_open_answer_document(document)
                serialized = json.dumps(document, ensure_ascii=False)
                if len(serialized.encode('utf-8')) > 32 * 1024:
                    raise ValidationError({'answer': ['open answer document exceeds 32 KB']})
                # Reports, dashboards and grading tools read the text projection.
                answer = {
                    'document': document,
                    'text': serialize_open_answer_document(document),
                }

            answer_obj, created = save_locked_answer(participant, question, answer)

        invalidate_question_detail(contest.id, answer_obj.question_id)

        return Response(
            ExamAnswerSerializer(answer_obj).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )

    @action(detail=False, methods=['get'], url_path='my-answers')
    def my_answers(self, request, contest_pk=None):
        """Get all answers for the current student in this contest.

        Reading one's own saved answers is not an exam operation, so it is not
        limited to the exam window: the dashboard shows them after the exam
        ends, before results are published, like the answer-proof report.
        """
        contest = self._get_contest(contest_pk)
        participant = ContestParticipant.objects.filter(
            contest=contest, user=request.user,
        ).first()
        if participant is None:
            raise ValidationError(NO_ATTEMPT_MESSAGE)

        # Device guard (hard block, skip if already submitted)
        if participant.exam_status != ExamStatus.SUBMITTED:
            conflict_response = self._device_conflict(contest, participant, request)
            if conflict_response is not None:
                return conflict_response

        answers = ExamAnswer.objects.filter(
            participant=participant
        ).select_related('question')
        return Response(ExamAnswerSerializer(answers, many=True).data)

    @action(detail=False, methods=['get'], url_path='results')
    def results(self, request, contest_pk=None):
        """Get graded results (only when results are published).

        Returns ``{"data": [...], "meta": {"total_score", "max_total_score"}}``.
        Each row keeps the raw ``score`` and adds ``effective_score`` /
        ``effective_max_score`` after score policies, computed by the same
        breakdown the student PDF report uses, so both show the same numbers.
        """
        contest = self._get_contest(contest_pk)

        # Check if results are published
        if not contest.results_published:
            if not can_manage_contest(request.user, contest):
                raise PermissionDenied('Results have not been published yet.')

        participant = ContestParticipant.objects.filter(
            contest=contest, user=request.user,
        ).first()
        if participant is None:
            raise ValidationError(NO_ATTEMPT_MESSAGE)

        answers = list(
            ExamAnswer.objects.filter(participant=participant)
            .select_related('question__group', 'graded_by')
        )
        scoring = ExamScoringService(contest)
        breakdown = scoring.get_participant_breakdown(
            participant, {answer.question_id: answer for answer in answers},
        )
        effective_max = scoring.get_effective_max_scores()
        effective_scores = {
            item['question_id']: item['score'] for item in breakdown.items
        }

        rows = ExamResultSerializer(answers, many=True).data
        for answer, row in zip(answers, rows):
            row['effective_score'] = effective_scores.get(answer.question_id)
            row['effective_max_score'] = float(scoring.round_score(
                effective_max.get(answer.question_id, answer.question.score)
            ))
        return envelope(rows, meta={
            'total_score': breakdown.total_score,
            'max_total_score': breakdown.max_total_score,
        })

    @action(detail=False, methods=['get'], url_path='all-answers')
    def all_answers(self, request, contest_pk=None):
        """List all answers for all students (TA/admin only).

        Query params:
        - `participant_id` / `user_id`: filter by participant.
        - `question_id`: filter by question.
        - `projection=grading`: return slim rows wrapped in
          `{"data": [...], "meta": {"count": N, "projection": "grading"}}`.
          Drops per-row question/participant name duplicates. Consumers join via
          `/exam-questions/` and the participants list.

        The default projection includes question and participant details for MCP."""
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can view all answers.')

        answers = ExamAnswer.objects.filter(participant__contest=contest)

        # Optional filters
        participant_id = request.query_params.get('participant_id')
        user_id = request.query_params.get('user_id')
        question_id = request.query_params.get('question_id')
        if participant_id:
            answers = answers.filter(participant_id=participant_id)
        elif user_id:
            answers = answers.filter(participant__user_id=user_id)
        if question_id:
            answers = answers.filter(question_id=question_id)

        projection = request.query_params.get('projection')
        if projection == 'grading':
            # Shared provenance belongs to the current grade, not the viewer's session.
            answers = answers.select_related('participant', 'graded_by').only(
                'participant__user_id', 'graded_by__username', 'question_id', 'answer',
                'is_correct', 'score', 'feedback', 'graded_at', 'created_at', 'updated_at',
            ).annotate(is_ai_graded=Exists(
                ExamBatchGradeWrite.objects.filter(
                    answer_id=OuterRef('pk'),
                    score=OuterRef('score'),
                    feedback=OuterRef('feedback'),
                    grader_id=OuterRef('graded_by_id'),
                    graded_at=OuterRef('graded_at'),
                )
            ))
            data = ExamAnswerGradingSerializer(answers, many=True).data
            meta = {
                'count': len(data),
                'projection': 'grading',
            }
            if question_id:
                meta['question_id'] = question_id
            return envelope(data, meta=meta)

        answers = answers.select_related('participant__user__profile', 'question__group', 'graded_by')
        return Response(ExamAnswerDetailSerializer(answers, many=True).data)

    @action(detail=False, methods=['get'], url_path='dashboard-summary')
    def dashboard_summary(self, request, contest_pk=None):
        """Contest result dashboard summary.

        Supports ``?kind=<alias|csv of enums>`` to filter the per-question
        ``questions`` array (e.g. ``?kind=subjective``). Contest-level summary
        (average, median, score distribution) is always computed over all
        questions so numbers stay consistent across callers. Contest staff can
        view it anytime; participants can view it after results are published.
        """
        contest = self._get_contest(contest_pk)
        is_staff = can_manage_contest(request.user, contest)
        if not is_staff and not (
            contest.results_published
            and ContestParticipant.objects.filter(contest=contest, user=request.user).exists()
        ):
            raise PermissionDenied('Results dashboard summary is not available.')

        if contest.contest_type == 'coding':
            return Response(build_coding_dashboard_summary(contest, request.user))

        return Response(build_paper_dashboard_summary(
            contest, is_staff=is_staff, kind_filter=parse_kind_filter(request.query_params.get('kind')),
        ))

    @action(detail=False, methods=['get'], url_path='question-detail')
    def question_detail(self, request, contest_pk=None):
        """Single-question dashboard detail (teacher/admin only)."""
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can view question detail.')

        question_id = request.query_params.get('question_id')
        if not question_id:
            raise ValidationError('question_id is required.')

        cache_key = question_detail_key(contest.id, question_id)
        cached_payload = cache.get(cache_key)
        if cached_payload is not None:
            return Response(cached_payload)

        question = get_object_or_404(ExamQuestion, pk=question_id, contest=contest)
        payload = build_question_detail(contest, question)
        cache.set(cache_key, payload, timeout=60)
        return Response(payload)
