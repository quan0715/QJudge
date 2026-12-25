"""Submission snapshots and grade events, inside the corresponding transaction."""
from ..models import Contest, ExamAnswer, GradeAppeal, GradeAppealMessage, SubmittedAnswer
from .question_context import question_prompt_with_context


def capture_submission(participant):
    answers = ExamAnswer.objects.filter(participant=participant).select_related("question__group")
    SubmittedAnswer.objects.bulk_create([
        SubmittedAnswer(exam_answer=a, submitted_at=participant.left_at, data={
            "answer": a.answer,
            "question_prompt": question_prompt_with_context(a.question),
            "question_type": a.question.question_type,
            "question_options": a.question.options,
            "answer_format": a.question.answer_format,
        }) for a in answers
    ], batch_size=100)


def grade_values(answer):
    return None if answer.score is None else float(answer.score), answer.feedback


def record_changes(contest, changes):
    """Append to existing tickets only, without notifications or status updates."""
    if not changes or not contest.results_published:
        return
    tickets = GradeAppeal.objects.filter(exam_answer_id__in=changes).values_list("exam_answer_id", "id")
    events = []
    for answer_id, ticket_id in tickets:
        answer, before = changes[answer_id]
        after = grade_values(answer)
        payload = {}
        if before[0] != after[0]:
            payload["score"] = {"before": before[0], "after": after[0], "max": answer.question.score}
        if before[1] != after[1]:
            payload["feedback"] = {"before": before[1], "after": after[1]}
        if payload:
            events.append(GradeAppealMessage(appeal_id=ticket_id, content="", grade_change=payload))
    GradeAppealMessage.objects.bulk_create(events)


def save_grade(contest, answer, before):
    """The grading transaction owns the answer lock and its before-image."""
    answer.save()
    if before != grade_values(answer):
        # Publication can change between request validation and acquiring the row lock.
        current = Contest.objects.only("results_published").get(pk=contest.pk)
        record_changes(current, {answer.pk: (answer, before)})
