"""
Permissions and role detection for classrooms.
"""
from rest_framework import permissions

#: Classroom roles that may manage the classroom and its contests.
CLASSROOM_MANAGER_ROLES = frozenset(('platform_admin', 'owner', 'manager'))

#: Roles that may also delete the classroom and change anyone's role in it.
CLASSROOM_TEACHER_ROLES = frozenset(('platform_admin', 'owner'))


def get_user_role_in_classroom(user, classroom):
    """
    Determine user's role in a classroom.

    Returns: 'platform_admin' | 'owner' | 'manager' | 'member' | None
    """
    if not user or not user.is_authenticated:
        return None

    if user.is_staff or user.is_superuser:
        return 'platform_admin'

    membership = classroom.memberships.filter(user=user).first()
    if membership:
        # Preserve API scope names for deployed clients and exam policies.
        return {'teacher': 'owner', 'ta': 'manager', 'student': 'member'}.get(membership.role)

    return None


def _classroom_of(obj):
    return obj if hasattr(obj, 'invite_code') else getattr(obj, 'classroom', None)


class IsClassroomManager(permissions.BasePermission):
    """Classroom teachers, TAs and platform admins can access."""

    def has_object_permission(self, request, view, obj):
        classroom = _classroom_of(obj)
        return classroom is not None and get_user_role_in_classroom(request.user, classroom) in CLASSROOM_MANAGER_ROLES


class IsClassroomTeacher(permissions.BasePermission):
    """Only classroom teachers and platform admins can access."""

    def has_object_permission(self, request, view, obj):
        classroom = _classroom_of(obj)
        return classroom is not None and get_user_role_in_classroom(request.user, classroom) in CLASSROOM_TEACHER_ROLES


class IsClassroomMember(permissions.BasePermission):
    """Any classroom member (including teachers and TAs) can access."""

    def has_object_permission(self, request, view, obj):
        classroom = _classroom_of(obj)
        return classroom is not None and get_user_role_in_classroom(request.user, classroom) is not None
