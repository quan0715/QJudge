from __future__ import annotations

from dataclasses import dataclass

from django.utils import timezone

from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamStatus,
)
from apps.contests.permissions import can_manage_coding_problem, can_manage_contest
from apps.users.models import User
from apps.contests.services.participation import NO_ATTEMPT_MESSAGE, is_contest_candidate


@dataclass(frozen=True)
class SubmissionAccessError(Exception):
    message: str


class SubmissionAccessPolicy:
    """
    Centralized access policy for submission-related checks.
    """

    @staticmethod
    def is_privileged(user: User, contest: Contest) -> bool:
        return can_manage_contest(user, contest)

    @classmethod
    def enforce_problem_access(cls, user: User, problem, contest: Contest | None = None, *, test_run=False, rehearsal=False):
        if contest is not None:
            from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

            if rehearsal:
                if contest.contest_type != "coding" or not cls.is_privileged(user, contest):
                    raise SubmissionAccessError("Only exam managers can rehearse a coding exam")
            elif not (test_run and contest.individual_duration_minutes and cls.is_privileged(user, contest)):
                cls.enforce_contest_submission(user, contest)
            binding = ContestQuestionBinding.objects.filter(
                contest=contest,
                coding_problem=problem,
                binding_type=QuestionAsset.AssetType.CODING,
            ).first()
            if binding is None:
                raise SubmissionAccessError("Problem does not belong to this contest")
            return binding

        if not can_manage_coding_problem(user, problem):
            raise SubmissionAccessError("You do not have access to this problem")
        return None

    @classmethod
    def enforce_contest_submission(cls, user: User, contest: Contest) -> bool:
        """
        Validate contest submission eligibility.
        Returns True when privileged (bypass) and raises SubmissionAccessError otherwise.
        """
        is_privileged = cls.is_privileged(user, contest)
        if is_privileged and not contest.individual_duration_minutes:
            return True

        if contest.restrict_students and not is_contest_candidate(user, contest):
            raise SubmissionAccessError("You are not assigned to this exam")
        if contest.status != "published":
            raise SubmissionAccessError("Contest is not published")

        now = timezone.now()
        if contest.start_time and now < contest.start_time:
            raise SubmissionAccessError("Contest has not started yet")
        if contest.end_time and now >= contest.end_time:
            raise SubmissionAccessError("Contest has ended")

        try:
            participant = ContestParticipant.objects.get(contest=contest, user=user)
        except ContestParticipant.DoesNotExist as exc:
            raise SubmissionAccessError(NO_ATTEMPT_MESSAGE) from exc

        if contest.individual_duration_minutes:
            if not participant.started_at or timezone.now() >= contest.candidate_deadline(participant.started_at):
                raise SubmissionAccessError("Outside your individual exam time")
        if contest.cheat_detection_enabled or contest.individual_duration_minutes:
            if participant.has_finished_exam:
                raise SubmissionAccessError(
                    "You have finished the exam and cannot submit anymore"
                )
            if participant.exam_status == ExamStatus.NOT_STARTED:
                raise SubmissionAccessError(
                    "You must start the exam before submitting."
                )
            if participant.exam_status == ExamStatus.PAUSED:
                raise SubmissionAccessError(
                    "Your exam is paused. Please resume the exam before submitting."
                )
            if participant.exam_status == ExamStatus.LOCKED:
                raise SubmissionAccessError("You have been locked out of this exam and cannot submit.")

        return False
