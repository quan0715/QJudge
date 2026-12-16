from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Dict, Optional

from django.db import transaction

from apps.contests.models import Contest
from apps.contests.services.activity_log import log_contest_activity
from apps.problems.models import CodingProblem
from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
from apps.submissions.models import Submission
from apps.users.models import User

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SubmissionCreateResult:
    submission: Submission
    should_judge: bool


class SubmissionService:
    """
    Core submission logic — creation, keyword validation, queue dispatch,
    and contest activity logging.
    """

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    @classmethod
    def create_and_dispatch(
        cls,
        *,
        user: User,
        data: Dict[str, Any],
        contest_id: Optional[int] = None,
        rehearsal: bool = False,
    ) -> Submission:
        """
        Single entry-point used by the view layer.
        Creates a submission, dispatches judging, and logs contest activity.
        """
        result = cls.create_submission(
            user=user,
            data=data,
            contest_id=contest_id,
            rehearsal=rehearsal,
        )

        if result.should_judge:
            cls._dispatch_judging(result)

            if not rehearsal:
                cls._log_contest_activity(result, user)

        return result.submission

    # ------------------------------------------------------------------
    # Submission creation
    # ------------------------------------------------------------------

    @staticmethod
    def create_submission(
        *,
        user: User,
        data: Dict[str, Any],
        contest_id: Optional[int] = None,
        rehearsal: bool = False,
    ) -> SubmissionCreateResult:
        contest = data.get("contest")
        if contest is None and contest_id:
            contest = Contest.objects.get(id=contest_id)
        if contest is None:
            raise SubmissionAccessError("Submissions require a contest")

        problem: CodingProblem = data["problem"]
        code: str = data.get("code", "")

        forbidden_keywords = problem.forbidden_keywords or []
        required_keywords = problem.required_keywords or []

        violation_message = SubmissionService._check_keywords(
            code=code,
            forbidden_keywords=forbidden_keywords,
            required_keywords=required_keywords,
        )

        create_payload = dict(data, is_rehearsal=rehearsal)

        with transaction.atomic():
            from apps.contests.services.exam_schedule import share_exam_lock
            from apps.contests.models import ContestParticipant
            contest = share_exam_lock(contest.pk)
            if not rehearsal:
                list(ContestParticipant.objects.select_for_update().filter(contest=contest, user=user))
            create_payload["contest"] = contest
            create_payload["contest_question_binding"] = SubmissionAccessPolicy.enforce_problem_access(
                user, problem, contest, rehearsal=rehearsal,
            )

            if violation_message:
                submission = Submission.all_records.create(
                    user=user,
                    status="KR",
                    score=0,
                    error_message=violation_message,
                    **create_payload,
                )
                return SubmissionCreateResult(submission=submission, should_judge=False)

            submission = Submission.all_records.create(user=user, **create_payload)

        return SubmissionCreateResult(submission=submission, should_judge=True)

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _dispatch_judging(result: SubmissionCreateResult) -> None:
        from apps.submissions.tasks import judge_submission

        sid = result.submission.id
        transaction.on_commit(
            lambda: judge_submission.apply_async(args=[sid], queue="high_priority")
        )

    @staticmethod
    def _log_contest_activity(result: SubmissionCreateResult, user: User) -> None:
        contest = result.submission.contest
        try:
            problem = result.submission.problem
            log_contest_activity(
                contest,
                user,
                "submit_code",
                f"Submitted code for problem: {problem.id if problem else 'Unknown'}",
            )
        except Exception:
            logger.debug("Failed to log contest activity", exc_info=True)

    @staticmethod
    def _check_keywords(
        *,
        code: str,
        forbidden_keywords: list[str],
        required_keywords: list[str],
    ) -> str:
        for keyword in forbidden_keywords:
            if keyword in code:
                return f"程式碼包含禁用關鍵字: {keyword}"

        for keyword in required_keywords:
            if keyword not in code:
                return f"程式碼缺少必須關鍵字: {keyword}"

        return ""
