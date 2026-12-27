"""Grade locked answers and record batch receipts in the same transaction."""
from django.db import transaction
from django.utils import timezone

from ..models import ExamAnswer, ExamBatchGradeWrite
from ..serializers import ExamAnswerGradeSerializer
from .exam_answer_dashboard import invalidate_question_detail
from .grade_history import grade_values, save_grade


def apply_grade(contest, answer, grader, *, score, feedback, graded_at, batch_ids=None):
    before = grade_values(answer)
    answer.score = score
    answer.feedback = feedback
    answer.graded_by = grader
    answer.graded_at = graded_at
    answer.is_correct = score > 0
    save_grade(contest, answer, before)
    if batch_ids:
        ExamBatchGradeWrite.objects.create(
            answer=answer, session_id=batch_ids[0], run_id=batch_ids[1], grader=grader,
            score=score, feedback=feedback, graded_at=graded_at,
        )
    invalidate_question_detail(contest.pk, answer.question_id)


def batch_grade_answers(contest, grader, grades, *, question_id, only_if_ungraded, batch_ids):
    answer_scope = ExamAnswer.objects.filter(participant__contest=contest)
    if question_id is not None:
        answer_scope = answer_scope.filter(question_id=question_id)
    now = timezone.now()
    results = []

    for entry in grades:
        if not isinstance(entry, dict):
            results.append({'exam_answer_id': None, 'status': 'error', 'detail': 'each grade must be an object'})
            continue
        answer_id = entry.get('exam_answer_id')
        score_val = entry.get('score')

        if answer_id is None or score_val is None:
            results.append({'exam_answer_id': answer_id, 'status': 'error', 'detail': 'exam_answer_id and score required'})
            continue

        with transaction.atomic():
            answer_obj = (
                answer_scope.select_related('question')
                .select_for_update(of=('self',)).filter(pk=answer_id).first()
            )
            if not answer_obj:
                results.append({'exam_answer_id': answer_id, 'status': 'error', 'detail': 'not found'})
                continue
            # A committed run must never restore a grade later revoked by
            # a teacher, even after a newer run has written the same answer.
            if batch_ids and ExamBatchGradeWrite.objects.filter(
                answer=answer_obj, session_id=batch_ids[0], run_id=batch_ids[1],
            ).exists():
                results.append({'exam_answer_id': answer_id, 'status': 'skipped'})
                continue
            if only_if_ungraded and answer_obj.score is not None:
                results.append({'exam_answer_id': answer_id, 'status': 'skipped'})
                continue

            serializer = ExamAnswerGradeSerializer(data=entry, context={'question': answer_obj.question})
            if not serializer.is_valid():
                results.append({'exam_answer_id': answer_id, 'status': 'error', 'detail': serializer.errors})
                continue
            score = serializer.validated_data['score']
            apply_grade(
                contest, answer_obj, grader, score=score, graded_at=now, batch_ids=batch_ids,
                feedback=serializer.validated_data['feedback'] if 'feedback' in entry else answer_obj.feedback,
            )
        results.append({'exam_answer_id': answer_id, 'status': 'ok', 'score': float(score)})

    return {'results': results, 'graded_count': sum(r['status'] == 'ok' for r in results)}
