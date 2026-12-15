"""Assignment is independent of attempts. None means the whole class, [] nobody."""
from rest_framework.exceptions import APIException, ValidationError

from .participation import attempted_participants, classroom_students, get_contest_classroom, roster_user_ids
from ..models import Contest, ExamSeatPlan


class AudienceConflict(APIException):
    status_code = 409
    default_detail = "The exam audience has changed. Reload before publishing."


def assignments_by_contest(bindings):
    """Missing key means whole class. An empty set is a restricted draft."""
    assigned = {b.contest_id: set() for b in bindings if b.contest.restrict_students}
    for cid, uid in Contest.assigned_students.through.objects.filter(
        contest_id__in=list(assigned)
    ).values_list("contest_id", "user_id"):
        assigned[cid].add(uid)
    return assigned


def can_edit_audience(contest):
    if contest.status != "draft":
        return False
    classroom = get_contest_classroom(contest)
    if not classroom:
        return False
    if contest.registrations.filter(started_as_student=True).exists():
        return False
    managers = classroom.memberships.filter(role__in=("teacher", "ta")).values("user_id")
    return not contest.registrations.exclude(user_id__in=managers).filter(
        user__is_staff=False, user__is_superuser=False
    ).exists()


def selected_ids(contest):
    if not contest.restrict_students:
        return None
    return list(contest.assigned_students.order_by("pk").values_list("pk", flat=True))


def pruned_audience(contest):
    """Only drop stale selections without an attempt. Never change live assignments."""
    if contest.status != "draft" or not contest.restrict_students:
        return None
    classroom = get_contest_classroom(contest)
    if not classroom:
        return None
    selected = set(selected_ids(contest))
    current = set(classroom_students(classroom).filter(user_id__in=selected).values_list("user_id", flat=True))
    removed = selected - current
    if not removed or not current:
        return None
    if attempted_participants(contest).filter(user_id__in=removed).exists():
        return None
    if contest.registrations.filter(user_id__in=removed, started_as_student=True).exists():
        return None
    return sorted(current)


def validate_audience(contest, data):
    if contest is None:
        return
    publishing = contest.status == "draft" and data.get("status") == "published"
    if publishing and "expected_assigned_student_ids" in data:
        expected = data["expected_assigned_student_ids"]
        if (sorted(expected) if expected is not None else None) != selected_ids(contest):
            raise AudienceConflict()
    field = "assigned_student_ids"
    if field in data:
        ids = data[field]
        if not can_edit_audience(contest) and (not ids or sorted(ids) != pruned_audience(contest)):
            raise ValidationError({field: "This audience is locked. Only unused stale selections can be removed."})
    elif publishing:
        ids = selected_ids(contest)
    else:
        return
    if ids is None:
        return
    if publishing and not ids:
        raise ValidationError({field: "Select at least one student before publishing."})
    classroom = get_contest_classroom(contest)
    if not classroom or len(ids) != classroom_students(classroom).filter(user_id__in=ids).count():
        raise ValidationError({field: "Select distinct current students of this classroom."})


def reconcile_seats(contest):
    # Reconcile at publication, never while a teacher is still picking students.
    if not contest.restrict_students:
        return
    # Keep the existing layout and seats of students still on the roster.
    plan = ExamSeatPlan.objects.select_for_update().filter(contest=contest).first()
    if plan is None:
        return
    roster = {str(uid) for uid in roster_user_ids(contest)}
    grid = [[("" if isinstance(cell, str) and cell not in roster else cell) for cell in row]
            for row in plan.grid]
    excluded = [uid for uid in plan.excluded_user_ids if uid in roster]
    if plan.grid != grid or plan.excluded_user_ids != excluded:
        plan.grid, plan.excluded_user_ids = grid, excluded
        plan.version += 1
        plan.save()
