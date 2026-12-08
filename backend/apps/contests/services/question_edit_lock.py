"""What a paper exam's existing answers allow a teacher to change (single source of truth).

The paper's structure stays editable throughout: questions can be added,
moved, regrouped, renumbered or deleted at any time. Once anyone has an
attempt, edits to an answered question go through the answer-preserving path
in ``locked_question_update``, which refuses only changes that would make the
stored answers point at something else (a new type, moved option slots).
"""
from __future__ import annotations

from rest_framework import status
from rest_framework.exceptions import APIException

from apps.contests.models import Contest, ExamAnswer
from apps.contests.services.participation import attempted_participants

LOCKED_ERROR_CODE = "CONTEST_QUESTION_EDIT_LOCKED"
LOCKED_ERROR_MESSAGE = "已有考生作答，無法變更題型或既有選項的位置"


class ContestQuestionEditLocked(APIException):
    """Raised when an edit would no longer match the answers already given."""

    status_code = status.HTTP_409_CONFLICT
    default_code = LOCKED_ERROR_CODE

    def __init__(self) -> None:
        super().__init__(
            detail={
                "code": LOCKED_ERROR_CODE,
                "message": LOCKED_ERROR_MESSAGE,
            }
        )


def has_exam_attempts(contest: Contest) -> bool:
    """Return whether anyone has sat this paper exam.

    Any attempt counts -- staff test runs included, the same as students;
    resetting the attempt clears it. Coding contests have no stored paper
    answers, so they never take the answer-preserving path.
    """
    if contest.contest_type != "paper_exam":
        return False
    return (
        attempted_participants(contest).exists()
        or ExamAnswer.objects.filter(participant__contest=contest).exists()
    )


def lock_contest_for_question_edit(
    *,
    contest: Contest,
) -> Contest:
    """Lock the contest row so concurrent paper edits serialize."""
    return Contest.objects.select_for_update().get(pk=contest.pk)
