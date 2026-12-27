"""ExamAnswerViewSet — student answer submission and TA grading."""
import json
from uuid import UUID
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from django.core.cache import cache
from django.db import transaction
from django.db.models import Exists, OuterRef
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from ..services.grade_history import grade_values, save_grade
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
    ExamAnswerGradeSerializer,
)
from ..services.exam_answer_dashboard import (
    build_paper_dashboard_summary, build_question_detail, invalidate_question_detail, question_detail_key,
)
from ..services.exam_answer_grading import apply_grade, batch_grade_answers
from ..services.coding_result_summary import build_coding_dashboard_summary
from ..services.exam_scoring import ExamScoringService
from ..services.question_kinds import SUBJECTIVE_QUESTION_TYPES, parse_kind_filter
from ..permissions import can_manage_contest
from apps.core.api.envelope import envelope
from ..services.open_answer_document import (
    serialize_open_answer_document,
    validate_open_answer_document,
)
from .exam_validation_response import (
    build_device_conflict_response_for_view,
    validate_exam_operation_for_view,
)
from ..services.participation import NO_ATTEMPT_MESSAGE, require_exam_assignment
from .exam_grading_unit import ExamGradingUnitMixin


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


class ExamAnswerViewSet(ExamGradingUnitMixin, viewsets.GenericViewSet):
    """
    ViewSet for exam answer operations.
    Students submit/retrieve answers; TAs grade answers and view results.
    """
    permission_classes = [permissions.IsAuthenticated]

    envelope_error_actions = {"all_answers", "results"}

    def _get_contest(self, contest_pk):
        contest = get_object_or_404(Contest, pk=contest_pk)
        require_exam_assignment(contest, self.request.user)
        return contest

    # ── Student endpoints ──

    @action(detail=False, methods=['post'], url_path='submit')
    def submit_answer(self, request, contest_pk=None):
        """Submit or update a single answer (auto-save)."""
        contest = self._get_contest(contest_pk)
        participant, error_response = validate_exam_operation_for_view(
            contest, request.user, require_in_progress=True
        )
        if error_response is not None:
            return error_response
        if participant is None:
            raise ValidationError(NO_ATTEMPT_MESSAGE)
        conflict = build_device_conflict_response_for_view(contest, participant, request)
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
            participant, error_response = validate_exam_operation_for_view(
                contest, request.user, require_in_progress=True, lock_participant=True
            )
            if error_response is not None:
                return error_response
            if participant is None:
                raise ValidationError(NO_ATTEMPT_MESSAGE)
            try:
                question = ExamQuestion.objects.get(
                    id=question_id, contest=contest
                )
            except ExamQuestion.DoesNotExist:
                return Response(
                    {'error': 'Question not found in this contest.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            if question.answer_format == ExamQuestionAnswerFormat.OPEN_DOCUMENT or "document" in answer:
                if question.question_type not in SUBJECTIVE_QUESTION_TYPES:
                    raise ValidationError({'answer': ['document is only supported for subjective questions']})
                document = answer.get('document')
                validate_open_answer_document(document)
                serialized = json.dumps(document, ensure_ascii=False)
                if len(serialized.encode('utf-8')) > 32 * 1024:
                    return Response(
                        {'answer': ['open answer document exceeds 32 KB']},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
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
            return Response(
                {'error': NO_ATTEMPT_MESSAGE},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Device guard (hard block, skip if already submitted)
        if participant.exam_status != ExamStatus.SUBMITTED:
            conflict_response = build_device_conflict_response_for_view(contest, participant, request)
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

    # ── TA/Admin endpoints ──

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
            return Response(
                {'error': 'question_id is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cache_key = question_detail_key(contest.id, question_id)
        cached_payload = cache.get(cache_key)
        if cached_payload is not None:
            return Response(cached_payload)

        question = get_object_or_404(ExamQuestion, pk=question_id, contest=contest)
        payload = build_question_detail(contest, question)
        cache.set(cache_key, payload, timeout=60)
        return Response(payload)

    @action(detail=True, methods=['post'], url_path='grade')
    @transaction.atomic
    def grade_answer(self, request, contest_pk=None, pk=None):
        """Grade a single answer (TA/admin only).

        The score may not exceed the question's maximum. Omitting ``feedback``
        keeps the saved feedback; send an empty string to clear it.
        """
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can grade answers.')

        answer_obj = get_object_or_404(
            ExamAnswer.objects.select_for_update().filter(participant__contest=contest).select_related('question'),
            pk=pk
        )

        serializer = ExamAnswerGradeSerializer(data=request.data, context={'question': answer_obj.question})
        serializer.is_valid(raise_exception=True)

        apply_grade(
            contest, answer_obj, request.user, score=serializer.validated_data['score'], graded_at=timezone.now(),
            feedback=serializer.validated_data['feedback'] if 'feedback' in request.data else answer_obj.feedback,
        )

        return Response(ExamAnswerDetailSerializer(answer_obj).data)

    @action(detail=False, methods=['post'], url_path='batch-grade')
    def batch_grade(self, request, contest_pk=None):
        """Batch grade multiple answers at once (TA/admin only).

        Request body: {"grades": [{"exam_answer_id": 123, "score": 8.5, "feedback": "..."}],
                       "only_if_ungraded": false}

        With ``only_if_ungraded`` an answer that already has a score is left
        untouched and reported as ``skipped`` (used by background AI grading so
        it never overwrites a TA's score). ``question_id`` limits writes to that
        question's answers; others are reported as ``not found``. Score limit
        and omitted ``feedback`` work as in ``grade``.
        """
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can grade answers.')

        grades = request.data.get('grades', [])
        only_if_ungraded = request.data.get('only_if_ungraded') is True
        batch_ids = None
        if 'batch_session_id' in request.data or 'batch_run_id' in request.data:
            if not only_if_ungraded:
                raise ValidationError('Batch receipts require only_if_ungraded.')
            try:
                batch_ids = (
                    UUID(str(request.data.get('batch_session_id'))),
                    UUID(str(request.data.get('batch_run_id'))),
                )
            except (ValueError, TypeError):
                raise ValidationError('Valid batch_session_id and batch_run_id are required.')
        if not isinstance(grades, list) or not grades:
            return Response(
                {'error': 'grades must be a non-empty array'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(batch_grade_answers(
            contest, request.user, grades, question_id=request.data.get('question_id'),
            only_if_ungraded=only_if_ungraded, batch_ids=batch_ids,
        ))

    @action(detail=False, methods=['get'], url_path='batch-writes')
    def batch_writes(self, request, contest_pk=None):
        """Recover this teacher's batch ledger without depending on artifacts."""
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can read batch writes.')
        try:
            session_id = UUID(str(request.query_params.get('session_id')))
        except (ValueError, TypeError):
            raise ValidationError('A valid session_id is required.')
        receipts = ExamBatchGradeWrite.objects.filter(
            answer__participant__contest=contest,
            grader=request.user,
            session_id=session_id,
        ).select_related('answer').order_by('answer_id', '-graded_at', '-pk').distinct('answer_id')
        return Response({'writes': [
            {
                'exam_answer_id': str(receipt.answer_id),
                'question_id': str(receipt.answer.question_id),
                'score': float(receipt.score),
                'feedback': receipt.feedback,
                'current': (
                    receipt.answer.score == receipt.score
                    and receipt.answer.feedback == receipt.feedback
                    and receipt.answer.graded_by_id == receipt.grader_id
                    and receipt.answer.graded_at == receipt.graded_at
                ),
            }
            for receipt in receipts
        ]})

    @action(detail=True, methods=['post'], url_path='ungrade')
    def ungrade_answer(self, request, contest_pk=None, pk=None):
        """Revoke grading for a single answer (TA/admin only).

        With ``expected_score`` (and optionally ``expected_feedback``) the grade
        is cleared only if it still matches; otherwise the answer is left as is
        and 409 is returned. Batch AI revert uses this so it never clears a
        grade another teacher saved after the AI wrote it. With
        ``expected_batch_session_id``, also verify the persisted receipt's
        grader and timestamp while holding the answer lock, even for same-value saves.
        """
        contest = self._get_contest(contest_pk)
        if not can_manage_contest(request.user, contest):
            raise PermissionDenied('Only contest staff can revoke grading.')

        expected_score = request.data.get('expected_score')
        expected_feedback = request.data.get('expected_feedback')
        batch_session_id = request.data.get('expected_batch_session_id')
        if 'expected_batch_session_id' in request.data:
            try:
                batch_session_id = UUID(str(batch_session_id))
            except (ValueError, TypeError):
                raise ValidationError({'expected_batch_session_id': ['A valid session_id is required.']})
        if expected_score is not None:
            if isinstance(expected_score, bool):
                raise ValidationError({'expected_score': ['A number is required.']})
            try:
                expected_score = Decimal(str(expected_score))
            except InvalidOperation:
                raise ValidationError({'expected_score': ['A number is required.']})

        with transaction.atomic():
            answer_obj = get_object_or_404(
                ExamAnswer.objects.select_for_update().filter(participant__contest=contest),
                pk=pk
            )
            if batch_session_id is not None and not ExamBatchGradeWrite.objects.filter(
                answer=answer_obj,
                session_id=batch_session_id,
                grader=request.user,
                grader_id=answer_obj.graded_by_id,
                graded_at=answer_obj.graded_at,
                score=answer_obj.score,
                feedback=answer_obj.feedback,
            ).exists():
                return Response(
                    {'error': 'The batch grade is no longer current; nothing was revoked.'},
                    status=status.HTTP_409_CONFLICT,
                )
            if expected_score is not None and (
                answer_obj.score is None
                or answer_obj.score != expected_score
                or (expected_feedback is not None and answer_obj.feedback != expected_feedback)
            ):
                return Response(
                    {'error': 'The grade changed since it was read; nothing was revoked.'},
                    status=status.HTTP_409_CONFLICT,
                )

            before = grade_values(answer_obj)
            answer_obj.score = None
            answer_obj.feedback = ''
            answer_obj.graded_by = None
            answer_obj.graded_at = None
            answer_obj.is_correct = None
            save_grade(contest, answer_obj, before)
        invalidate_question_detail(contest.id, answer_obj.question_id)

        return Response(ExamAnswerDetailSerializer(answer_obj).data)
