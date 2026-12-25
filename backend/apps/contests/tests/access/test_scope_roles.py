"""
Unit tests for the contest scope role system.

Covers:
  - get_contest_scope_role() for all 6 roles
  - can_manage_contest() for manager vs non-manager roles
  - BASE_ROLE_PERMISSIONS structure with new scope keys
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from uuid import uuid4
from django.utils import timezone

from apps.contests.models import Contest, ContestParticipant, ExamStatus
from apps.contests.permissions import (
    MANAGER_SCOPE_ROLES,
    can_manage_contest,
    get_contest_scope_role,
)
from apps.contests.access_policy import BASE_ROLE_PERMISSIONS
from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.users.models import User


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def platform_admin() -> User:
    return User.objects.create_superuser(
        username="scope_platform_admin",
        email="scope_platform_admin@example.com",
        password="pass",
    )


@pytest.fixture
def owner() -> User:
    return User.objects.create_user(
        username="scope_owner",
        email="scope_owner@example.com",
        password="pass",
        role="teacher",
    )


@pytest.fixture
def co_owner(owner: User) -> User:
    return User.objects.create_user(
        username="scope_co_owner",
        email="scope_co_owner@example.com",
        password="pass",
        role="teacher",
    )


@pytest.fixture
def participant_user() -> User:
    return User.objects.create_user(
        username="scope_participant",
        email="scope_participant@example.com",
        password="pass",
        role="student",
    )


@pytest.fixture
def outsider() -> User:
    return User.objects.create_user(
        username="scope_outsider",
        email="scope_outsider@example.com",
        password="pass",
        role="student",
    )


@pytest.fixture
def contest(owner: User, co_owner: User) -> Contest:
    c = Contest.objects.create(
        name="Scope Role Test Contest",
        owner=owner,
        status="published",
        start_time=timezone.now() - timedelta(hours=1),
        end_time=timezone.now() + timedelta(hours=1),
    )
    classroom = Classroom.objects.create(
        name="Scope Role Classroom",
        owner=owner,
        invite_code=uuid4().hex[:8].upper(),
    )
    ClassroomMember.objects.create(classroom=classroom, user=co_owner, role="ta")
    ClassroomContest.objects.create(classroom=classroom, contest=c)
    return c


@pytest.fixture
def registered_participant(contest: Contest, participant_user: User) -> ContestParticipant:
    classroom = contest.classroom_bindings.get().classroom
    ClassroomMember.objects.create(classroom=classroom, user=participant_user, role="student")
    return ContestParticipant.objects.create(
        contest=contest,
        user=participant_user,
        exam_status=ExamStatus.NOT_STARTED,
    )


# ---------------------------------------------------------------------------
# get_contest_scope_role
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_scope_role_platform_admin(platform_admin: User, contest: Contest) -> None:
    assert get_contest_scope_role(platform_admin, contest) == 'platform_admin'


@pytest.mark.django_db
def test_scope_role_owner(owner: User, contest: Contest) -> None:
    assert get_contest_scope_role(owner, contest) == 'owner'


@pytest.mark.django_db
def test_scope_role_co_owner(co_owner: User, contest: Contest) -> None:
    assert get_contest_scope_role(co_owner, contest) == 'co_owner'


@pytest.mark.django_db
def test_scope_role_participant(
    participant_user: User, contest: Contest, registered_participant: ContestParticipant
) -> None:
    assert get_contest_scope_role(participant_user, contest) == 'participant'


@pytest.mark.django_db
def test_scope_role_outsider(outsider: User, contest: Contest) -> None:
    assert get_contest_scope_role(outsider, contest) == 'outsider'


@pytest.mark.django_db
def test_scope_role_anonymous(contest: Contest) -> None:
    from unittest.mock import Mock
    anon = Mock()
    anon.is_authenticated = False
    assert get_contest_scope_role(anon, contest) == 'anonymous'


@pytest.mark.django_db
def test_scope_role_none_user(contest: Contest) -> None:
    assert get_contest_scope_role(None, contest) == 'anonymous'


# ---------------------------------------------------------------------------
# can_manage_contest
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_can_manage_platform_admin(platform_admin: User, contest: Contest) -> None:
    assert can_manage_contest(platform_admin, contest) is True


@pytest.mark.django_db
def test_can_manage_owner(owner: User, contest: Contest) -> None:
    assert can_manage_contest(owner, contest) is True


@pytest.mark.django_db
def test_can_manage_co_owner(co_owner: User, contest: Contest) -> None:
    assert can_manage_contest(co_owner, contest) is True


@pytest.mark.django_db
def test_cannot_manage_participant(
    participant_user: User, contest: Contest, registered_participant: ContestParticipant
) -> None:
    assert can_manage_contest(participant_user, contest) is False


@pytest.mark.django_db
def test_cannot_manage_outsider(outsider: User, contest: Contest) -> None:
    assert can_manage_contest(outsider, contest) is False


# ---------------------------------------------------------------------------
# MANAGER_SCOPE_ROLES constant
# ---------------------------------------------------------------------------

def test_manager_scope_roles_contents() -> None:
    assert 'platform_admin' in MANAGER_SCOPE_ROLES
    assert 'owner' in MANAGER_SCOPE_ROLES
    assert 'co_owner' in MANAGER_SCOPE_ROLES
    assert 'participant' not in MANAGER_SCOPE_ROLES
    assert 'outsider' not in MANAGER_SCOPE_ROLES
    assert 'anonymous' not in MANAGER_SCOPE_ROLES


@pytest.mark.django_db
def test_classroom_bound_contest_uses_only_classroom_scope(owner: User) -> None:
    legacy_contest_owner = User.objects.create_user(
        username="legacy_contest_owner",
        email="legacy_contest_owner@example.com",
        password="pass",
        role="teacher",
    )
    classroom_ta = User.objects.create_user(
        username="classroom_ta",
        email="classroom_ta@example.com",
        password="pass",
        role="teacher",
    )
    contest = Contest.objects.create(
        name="Bound Contest",
        owner=legacy_contest_owner,
        status="published",
        start_time=timezone.now() - timedelta(hours=1),
        end_time=timezone.now() + timedelta(hours=1),
    )
    classroom = Classroom.objects.create(
        name="Bound Classroom",
        owner=owner,
        invite_code=uuid4().hex[:8].upper(),
    )
    ClassroomMember.objects.create(classroom=classroom, user=classroom_ta, role="ta")
    ClassroomContest.objects.create(classroom=classroom, contest=contest)

    assert get_contest_scope_role(owner, contest) == "owner"
    assert get_contest_scope_role(classroom_ta, contest) == "co_owner"
    # The contest creator has no role outside the classroom.
    assert get_contest_scope_role(legacy_contest_owner, contest) == "outsider"
    assert can_manage_contest(legacy_contest_owner, contest) is False
    assert can_manage_contest(classroom_ta, contest) is True


# ---------------------------------------------------------------------------
# BASE_ROLE_PERMISSIONS scope-role keys
# ---------------------------------------------------------------------------

def test_base_permissions_platform_admin() -> None:
    perms = BASE_ROLE_PERMISSIONS['platform_admin']
    assert 'manage_contest_lifecycle' in perms
    assert 'manage_participants' in perms
    assert 'manage_contest_settings' in perms
    assert 'view_scoreboard_full' in perms


def test_base_permissions_co_owner_match_owner() -> None:
    """Classroom TAs can do everything the classroom owner can in a contest."""
    assert BASE_ROLE_PERMISSIONS['co_owner'] == BASE_ROLE_PERMISSIONS['owner']


def test_base_permissions_participant() -> None:
    perms = BASE_ROLE_PERMISSIONS['participant']
    assert 'submit' in perms
    assert 'create_clarification' not in perms
    assert 'manage_contest_settings' not in perms


@pytest.mark.django_db
def test_archived_questions_have_no_contest_permissions(owner, contest):
    from django.apps import apps
    from apps.contests.permissions import get_contest_permissions

    assert not hasattr(contest, "clarifications")
    assert "can_manage_clarifications" not in get_contest_permissions(owner, contest)
    assert all("manage_clarifications" not in grants for grants in BASE_ROLE_PERMISSIONS.values())
    archive = apps.get_model("contests", "ArchivedClarification")
    assert archive._meta.db_table == "contest_clarifications"
    assert not archive._meta.default_permissions


@pytest.mark.django_db
def test_retirement_preserves_questions_and_assigned_permissions(owner, contest):
    from importlib import import_module

    from django.apps import apps
    from django.contrib.auth.models import Permission
    from django.contrib.contenttypes.models import ContentType
    from django.db import connection

    archive = apps.get_model("contests", "ArchivedClarification")
    record = archive.objects.create(contest=contest, author=owner, question="Example", answer="Reply")
    content_type = ContentType.objects.get_for_model(archive)
    unused = Permission.objects.create(content_type=content_type, codename="add_clarification", name="Add")
    assigned = Permission.objects.create(content_type=content_type, codename="view_clarification", name="View")
    owner.user_permissions.add(assigned)
    migration = import_module("apps.contests.migrations.0020_archive_clarifications")
    migration.retire_permissions(apps, connection.schema_editor())
    assert not Permission.objects.filter(pk=unused.pk).exists()
    assert owner.user_permissions.filter(pk=assigned.pk).exists()
    record.refresh_from_db()
    assert (record.question, record.answer) == ("Example", "Reply")


def test_base_permissions_outsider_minimal() -> None:
    perms = BASE_ROLE_PERMISSIONS['outsider']
    assert perms == set()


def test_base_permissions_anonymous_minimal() -> None:
    perms = BASE_ROLE_PERMISSIONS['anonymous']
    assert perms == set()


@pytest.mark.django_db
def test_object_permissions_resolve_the_contest_from_either_shape(
    owner: User, co_owner: User, outsider: User, contest: Contest
) -> None:
    from types import SimpleNamespace

    from apps.contests.permissions import IsContestOwnerOrAdmin

    def request_for(user):
        return SimpleNamespace(user=user)

    related = SimpleNamespace(contest=contest)
    manage = IsContestOwnerOrAdmin()

    assert manage.has_object_permission(request_for(co_owner), None, contest) is True
    assert manage.has_object_permission(request_for(co_owner), None, related) is True
    assert manage.has_object_permission(request_for(owner), None, related) is True
    assert manage.has_object_permission(request_for(outsider), None, contest) is False
