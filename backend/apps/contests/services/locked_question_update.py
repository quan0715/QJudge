"""Atomic wording and grading updates after a paper exam attempt."""
from __future__ import annotations

import json
from typing import Literal

from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError as DRFValidationError

from apps.contests.models import (
    Contest,
    ExamAnswer,
    ExamQuestion,
    ExamQuestionType,
)

from .grade_history import grade_values, record_changes
from .question_edit_lock import ContestQuestionEditLocked

ExistingGradesAction = Literal["regrade", "keep", "mark_pending"]

WORDING_FIELDS = frozenset({"prompt", "options"})
OBJECTIVE_QUESTION_TYPES = frozenset({
    ExamQuestionType.TRUE_FALSE,
    ExamQuestionType.SINGLE_CHOICE,
    ExamQuestionType.MULTIPLE_CHOICE,
})
OBJECTIVE_REGRADING_FIELDS = frozenset({"correct_answer", "score"})
SUBJECTIVE_REVIEW_FIELDS = frozenset({
    "correct_answer",
    "reference_answer_document",
    "score",
})
POLICY_FIELDS = frozenset({"score_policy", "score_policy_config"})
# Where a question sits on the paper; moving it leaves its answers untouched.
STRUCTURE_FIELDS = frozenset({"order", "group", "order_in_group"})
EXPLANATION_FIELDS = frozenset({"explanation", "explanation_document"})
GRADING_FIELDS = (
    OBJECTIVE_REGRADING_FIELDS
    | SUBJECTIVE_REVIEW_FIELDS
    | POLICY_FIELDS
    | EXPLANATION_FIELDS
)


def _changed_fields(question: ExamQuestion, values: dict) -> set[str]:
    changes = set()
    for name, value in values.items():
        previous = getattr(question, name)
        if name == "correct_answer":
            # JSON booleans (including those inside lists) are not integer
            # answer indexes, even though Python considers False == 0.
            previous = json.dumps(previous, sort_keys=True)
            value = json.dumps(value, sort_keys=True)
        if previous != value:
            changes.add(name)
    return changes


def _validate_action(
    *,
    question: ExamQuestion,
    changes: set[str],
    action: ExistingGradesAction | None,
) -> None:
    objective = question.question_type in OBJECTIVE_QUESTION_TYPES
    objective_impact = objective and bool(changes & OBJECTIVE_REGRADING_FIELDS)
    subjective_impact = not objective and bool(changes & SUBJECTIVE_REVIEW_FIELDS)

    if objective_impact:
        allowed = {"regrade"}
    elif subjective_impact:
        allowed = {"keep", "mark_pending"}
    elif changes <= WORDING_FIELDS | EXPLANATION_FIELDS | STRUCTURE_FIELDS:
        allowed = {None, "keep"}
    else:
        allowed = {"keep"}

    if action not in allowed:
        raise DRFValidationError({
            "existing_grades_action": "action does not match the locked change",
        })


@transaction.atomic
def apply_locked_question_update(
    *,
    question: ExamQuestion,
    validated_data: dict,
    action: ExistingGradesAction | None,
) -> ExamQuestion:
    """Apply an edit without changing the meaning of stored answer indexes."""
    contest = Contest.objects.select_for_update().get(pk=question.contest_id)
    locked_question = ExamQuestion.objects.select_for_update().get(pk=question.pk)
    changes = _changed_fields(locked_question, validated_data)
    if changes - (GRADING_FIELDS | WORDING_FIELDS | STRUCTURE_FIELDS):
        raise ContestQuestionEditLocked()
    if "options" in changes:
        if locked_question.question_type not in {
            ExamQuestionType.SINGLE_CHOICE, ExamQuestionType.MULTIPLE_CHOICE,
        }:
            raise ContestQuestionEditLocked()
        # Stored answers and keys refer to positions. Existing slots may be
        # relabelled, and new slots may be appended.
        old = locked_question.options
        new = validated_data["options"]
        replaced = {previous for previous, current in zip(old, new) if previous != current}
        inserted = {current for i, current in enumerate(new) if i >= len(old) or current != old[i]}
        if len(new) < len(old) or replaced & inserted:
            raise DRFValidationError({
                "options": "已有考生作答，可原位修正選項文字或在末尾新增選項。請保留既有選項的位置。",
            })
    if not changes:
        return locked_question
    if (
        "correct_answer" in changes
        and validated_data["correct_answer"] is None
        and locked_question.question_type in OBJECTIVE_QUESTION_TYPES
    ):
        raise DRFValidationError({
            "correct_answer": "objective answer cannot be cleared after students have started",
        })

    _validate_action(
        question=locked_question,
        changes=changes,
        action=action,
    )

    for name, value in validated_data.items():
        setattr(locked_question, name, value)
    locked_question.save(update_fields=[*changes, "updated_at"])

    if action in {"regrade", "mark_pending"}:
        answers = list(ExamAnswer.objects.select_for_update().filter(question=locked_question))
        changes_by_id = {a.pk: (a, grade_values(a)) for a in answers}
    if action == "regrade":
        now = timezone.now()
        for answer in answers:
            answer.question = locked_question
            answer.auto_grade()
            answer.graded_by = None
            answer.graded_at = None
            answer.updated_at = now
        if answers:
            ExamAnswer.objects.bulk_update(
                answers,
                ["score", "is_correct", "graded_by", "graded_at", "updated_at"],
            )
    elif action == "mark_pending":
        for answer in answers:
            answer.question = locked_question
            answer.score = None
        ExamAnswer.objects.filter(question=locked_question).update(
            score=None, is_correct=None, graded_by=None, graded_at=None,
            updated_at=timezone.now(),
        )
    if action in {"regrade", "mark_pending"}:
        record_changes(contest, changes_by_id)

    policy_changed = bool(changes & POLICY_FIELDS)
    scores_changed = action in {"regrade", "mark_pending"} or policy_changed
    if scores_changed and contest.results_published:
        contest.results_published = False
        contest.save(update_fields=["results_published", "updated_at"])

    cache_key = f"contest:{contest.id}:exam_question_detail:{locked_question.id}:v2"
    transaction.on_commit(lambda: cache.delete(cache_key))
    return locked_question
