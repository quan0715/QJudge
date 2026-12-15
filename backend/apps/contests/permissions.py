"""
Permissions and role detection for contests.
"""
from rest_framework import permissions
from django.utils import timezone


# ---------------------------------------------------------------------------
# Scope Role System
# ---------------------------------------------------------------------------

#: All roles that can manage contest resources (create/update/delete).
MANAGER_SCOPE_ROLES = frozenset(('platform_admin', 'owner', 'co_owner'))

CLASSROOM_SCOPE_TO_CONTEST_SCOPE = {
    'platform_admin': 'platform_admin',
    'owner': 'owner',
    'manager': 'co_owner',
    'member': 'participant',
    None: 'outsider',
}


def map_classroom_role_to_contest_scope(classroom_role: str | None) -> str:
    return CLASSROOM_SCOPE_TO_CONTEST_SCOPE.get(classroom_role, 'outsider')


#: Everything a contest manager may do. Classroom teachers and TAs manage a
#: contest identically; only classroom-level actions tell them apart.
_MANAGER_PERMISSIONS = frozenset({
    'manage_contest_settings', 'manage_contest_lifecycle',
    'manage_participants', 'manage_problems',
    'view_scoreboard_full', 'view_report', 'export_report',
    'submit', 'view_draft', 'view_participants',
    'manage_clarifications', 'view_all_submissions',
})

#: Actions each scope role may perform. The UI flags below and
#: ``ContestAccessPolicy`` both read this table.
BASE_ROLE_PERMISSIONS = {
    'platform_admin': _MANAGER_PERMISSIONS,
    'owner': _MANAGER_PERMISSIONS,
    'co_owner': _MANAGER_PERMISSIONS,
    'participant': {
        'view_scoreboard_limited', 'submit', 'view_own_report',
        'create_clarification',
    },
    'outsider': set(),
    'anonymous': set(),
}


def _get_primary_classroom_binding(contest):
    return (
        contest.classroom_bindings.select_related('classroom')
        .order_by('bound_at')
        .first()
    )


def get_contest_scope_role(user, contest) -> str:
    """
    Return the scope role for *user* within *contest*.

    Every contest belongs to a classroom, and the user's role in its primary
    (earliest) bound classroom determines access, subject to student assignment:

      platform_admin  – system staff / superuser
      owner           – classroom teacher
      co_owner        – classroom TA
      participant     – classroom student
      outsider        – authenticated, not in the classroom
      anonymous       – unauthenticated
    """
    if not user or not user.is_authenticated:
        return 'anonymous'
    if user.is_staff or user.is_superuser:
        return 'platform_admin'

    binding = _get_primary_classroom_binding(contest)
    if binding is None:
        return 'outsider'

    from apps.classrooms.permissions import get_user_role_in_classroom

    role = get_user_role_in_classroom(user, binding.classroom)
    if role == "member" and contest.restrict_students and not contest.assigned_students.filter(pk=user.pk).exists():
        return "outsider"
    return map_classroom_role_to_contest_scope(role)


def can_manage_contest(user, contest) -> bool:
    """Return True if *user* has management rights over *contest*."""
    return get_contest_scope_role(user, contest) in MANAGER_SCOPE_ROLES


def can_manage_coding_problem(user, problem) -> bool:
    """Platform admins, the problem's author, or managers of a contest that uses it."""
    if not user or not user.is_authenticated:
        return False
    if user.is_staff or user.is_superuser or problem.created_by_id == user.id:
        return True
    from apps.question_bank.models import ContestQuestionBinding

    bindings = ContestQuestionBinding.objects.filter(coding_problem=problem).select_related('contest')
    return any(can_manage_contest(user, binding.contest) for binding in bindings)


def can_list_contest_problems(user, contest, participant):
    role = get_contest_scope_role(user, contest)
    if role in MANAGER_SCOPE_ROLES:
        return True
    if role != 'participant' or contest.status != 'published':
        return False
    if contest.start_time and timezone.now() < contest.start_time:
        return False
    return not contest.individual_duration_minutes or bool(participant and participant.started_at)


def can_view_scoreboard(contest, role):
    if contest.individual_duration_minutes:
        return False
    return (
        'view_scoreboard_full' in BASE_ROLE_PERMISSIONS[role]
        or contest.scoreboard_visible_during_contest
        or bool(contest.end_time and timezone.now() > contest.end_time)
    )


def get_contest_permissions(user, contest):
    """Return the contest UI permission flags for *user*."""
    from .services.audience import can_edit_audience, pruned_audience
    from .services.participation import can_change_exam_timing

    role = get_contest_scope_role(user, contest)
    granted = BASE_ROLE_PERMISSIONS[role]
    manage_settings = 'manage_contest_settings' in granted
    editable = manage_settings and can_edit_audience(contest)
    return {
        'can_switch_view': 'manage_problems' in granted,
        'can_edit_contest': 'manage_contest_settings' in granted,
        'can_edit_audience': editable,
        'can_prune_audience': manage_settings and not editable and pruned_audience(contest) is not None,
        'can_change_timing': 'manage_contest_settings' in granted and can_change_exam_timing(contest),
        'can_toggle_status': 'manage_contest_lifecycle' in granted,
        'can_delete_contest': 'manage_contest_lifecycle' in granted,
        'can_publish_problems': 'manage_problems' in granted,
        'can_view_all_submissions': 'view_all_submissions' in granted,
        'can_view_full_scoreboard': can_view_scoreboard(contest, role),
        'can_manage_clarifications': 'manage_clarifications' in granted,
    }


def _contest_of(obj):
    from .models import Contest  # local import avoids cycles

    return obj if isinstance(obj, Contest) else getattr(obj, 'contest', None)


class IsContestOwnerOrAdmin(permissions.BasePermission):
    """
    Object-level permission for contest managers: platform_admin, owner, or co_owner.
    The contest must be reachable via ``obj`` directly or ``obj.contest``.
    """
    def has_object_permission(self, request, view, obj):
        if not request.user or not request.user.is_authenticated:
            return False
        contest = _contest_of(obj)
        if contest is None:
            return False
        return can_manage_contest(request.user, contest)
