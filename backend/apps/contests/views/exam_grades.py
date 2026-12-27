"""Grade, audit and revoke teacher writes."""
from uuid import UUID
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from django.db import transaction
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from django.shortcuts import get_object_or_404

from apps.core.api.envelope import contract_error_response

from ..services.grade_history import grade_values, save_grade
from ..models import ExamAnswer, ExamBatchGradeWrite
from ..serializers import ExamAnswerDetailSerializer, ExamAnswerGradeSerializer
from ..services.exam_answer_dashboard import invalidate_question_detail
from ..services.exam_answer_grading import apply_grade, batch_grade_answers
from ..permissions import can_manage_contest


class ExamGradeMixin:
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
            raise ValidationError({'grades': ['grades must be a non-empty array']})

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
                return contract_error_response(
                    request, "grade_conflict", 'The batch grade is no longer current; nothing was revoked.', status=409,
                )
            if expected_score is not None and (
                answer_obj.score is None
                or answer_obj.score != expected_score
                or (expected_feedback is not None and answer_obj.feedback != expected_feedback)
            ):
                return contract_error_response(
                    request, "grade_conflict", 'The grade changed since it was read; nothing was revoked.', status=409,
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
