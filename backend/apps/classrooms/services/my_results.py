"""A member's own submission state and published scores per classroom contest.

Scores come from the same single-contest helpers as the gradebook, with the
classroom owner as scoreboard viewer, so each number matches the gradebook.
Each contest with published results is scored in full and then narrowed to
this user: simple and always consistent, at the cost of one scoreboard pass
per contest per request.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from apps.classrooms.models import Classroom
from apps.contests.models import ContestParticipant, ExamStatus
from apps.submissions.models import Submission

from .gradebook import _coding_scores, _paper_exam_scores


@dataclass(frozen=True)
class MyContestResult:
    contest_id: uuid.UUID
    submitted: bool
    judging: bool
    score: float | None
    max_score: float | None


def build_my_results(classroom: Classroom, user) -> list[MyContestResult]:
    bindings = classroom.classroom_contests.select_related("contest").filter(
        contest__status="published"
    )
    submitted_ids = set(
        ContestParticipant.objects.filter(
            user=user,
            contest__in=[binding.contest_id for binding in bindings],
            exam_status=ExamStatus.SUBMITTED,
        ).values_list("contest_id", flat=True)
    )
    individual_ids = [
        binding.contest_id for binding in bindings
        if binding.contest.individual_duration_minutes and binding.contest_id in submitted_ids
    ]
    judging_ids = set(
        Submission.objects.filter(
            user=user, contest_id__in=individual_ids, status__in=Submission.UNFINISHED_STATUSES
        ).order_by().values_list("contest_id", flat=True).distinct()
    )
    results: list[MyContestResult] = []
    for binding in bindings:
        contest = binding.contest
        score: float | None = None
        max_score: float | None = None
        judging = contest.id in judging_ids
        submitted = contest.id in submitted_ids
        show_score = submitted if contest.individual_duration_minutes else contest.results_published
        if show_score and not judging:
            if contest.contest_type == "paper_exam":
                max_score, totals = _paper_exam_scores(contest)
            else:
                max_score, totals = _coding_scores(contest, classroom.owner)
            score = totals.get(user.id)
        results.append(
            MyContestResult(
                contest_id=contest.id,
                submitted=submitted,
                judging=judging,
                score=score,
                max_score=max_score,
            )
        )
    return results


def my_results_to_payload(results: list[MyContestResult]) -> list[dict]:
    return [
        {
            "contest_id": str(result.contest_id),
            "submitted": result.submitted,
            "judging": result.judging,
            "score": result.score,
            "max_score": result.max_score,
        }
        for result in results
    ]
