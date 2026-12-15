"""Who may take a contest, and when their attempt record comes into existence.

Classroom students are eligible by default. A restricted exam additionally
requires an explicit assignment. Managers retain their trial access.
The ContestParticipant row is an attempt record, created on first check-in
or start. It never grants access on its own.

A staff attempt is an ordinary attempt record; nothing marks it as a trial.
It shows on the teacher's roster like any other attempt, and staff clear it
with the existing "reset exam record" action once they are done testing.

A contest without a classroom binding has no candidates. The API has no path
that creates one (``ContestViewSet.create`` refuses), so this only ever
applies to legacy or fixture data.
"""

from __future__ import annotations

from django.db.models import Q, QuerySet
from rest_framework.exceptions import PermissionDenied

from ..models import Contest, ContestParticipant, ExamStatus
from ..permissions import get_contest_scope_role

NOT_A_CANDIDATE_MESSAGE = "Only members of this contest's classroom can take it."
# The attempt record is created by the first check-in or start, so its absence
# means exactly this -- there is no registration step it could stand for.
NO_ATTEMPT_MESSAGE = "You have not started this exam."


def get_contest_classroom(contest: Contest):
    """The classroom whose membership defines who may take this contest."""
    binding = (
        contest.classroom_bindings.select_related("classroom")
        .order_by("bound_at")
        .first()
    )
    return binding.classroom if binding is not None else None


def is_contest_candidate(user, contest: Contest) -> bool:
    """Recheck membership and assignment, including on resume."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_staff or user.is_superuser:
        return get_contest_classroom(contest) is not None
    return get_contest_scope_role(user, contest) not in {"anonymous", "outsider"}


def require_exam_assignment(contest: Contest, user) -> None:
    """A historical attempt cannot grant access to a restricted exam."""
    if contest.restrict_students and not is_contest_candidate(user, contest):
        raise PermissionDenied("You are not assigned to this exam.")


def ensure_candidate_participant(contest: Contest, user) -> ContestParticipant:
    """Return the user's attempt record, creating it on their first exam action.

    Eligibility is re-checked even when a row already exists: someone removed
    from the classroom keeps their history but cannot start or resume.
    """
    if not is_contest_candidate(user, contest):
        raise PermissionDenied(NOT_A_CANDIDATE_MESSAGE)
    participant, _created = ContestParticipant.objects.get_or_create(
        contest=contest,
        user=user,
    )
    return participant


def _classroom_staff_ids(classroom) -> set[int]:
    return set(
        classroom.memberships.filter(role__in=("teacher", "ta")).values_list("user_id", flat=True)
    )


def classroom_students(classroom):
    return classroom.memberships.filter(role="student", user__is_staff=False, user__is_superuser=False)


def student_member_ids(contest: Contest) -> list[int]:
    """Expected students only. Managers appear on the roster after a trial."""
    classroom = get_contest_classroom(contest)
    if classroom is None:
        return []
    students = classroom_students(classroom)
    if contest.restrict_students:
        students = students.filter(user__assigned_exams=contest)
    return list(students.values_list("user_id", flat=True))


def attempted_participants(contest: Contest) -> QuerySet[ContestParticipant]:
    """Attempt records of everyone who actually sat this contest.

    The single source for standings, scoring, result exports and the question
    edit lock. No role filtering: a staff test run counts like any other
    attempt until it is reset. A row that only checked in, or was reset back
    to not started, has not sat the exam and is left out.
    """
    return contest.registrations.filter(
        Q(started_at__isnull=False) | ~Q(exam_status=ExamStatus.NOT_STARTED)
    )


def can_change_exam_timing(contest: Contest) -> bool:
    """Staff trials and attendance-only rows do not lock a coding exam."""
    if contest.contest_type != "coding":
        return False
    if contest._state.adding:
        return True
    if contest.registrations.filter(started_as_student=True).exists():
        return False
    # Compatibility for records written by older servers during a rolling upgrade.
    attempts = attempted_participants(contest).filter(started_as_student=None).exclude(
        user__is_staff=True
    ).exclude(user__is_superuser=True)
    classroom = get_contest_classroom(contest)
    if classroom:
        attempts = attempts.exclude(user_id__in=_classroom_staff_ids(classroom))
    return not attempts.exists()


def roster_user_ids(contest: Contest) -> list[int]:
    """Everyone a teacher should see on this contest's roster.

    Assigned classroom students -- with or without an attempt record -- plus
    anyone who actually sat it, staff included. Listing staff attempts is what
    lets a teacher find and reset their own test run; listing past attempts
    keeps a result visible after its owner leaves the classroom.
    """
    attempted = set(
        attempted_participants(contest).values_list("user_id", flat=True)
    )
    return sorted(set(student_member_ids(contest)) | attempted)
