from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.classrooms.models import Classroom, ClassroomMember
from apps.users.models import User

LIST_URL = '/api/v1/classrooms/'


@pytest.fixture
def staff_user() -> User:
    return User.objects.create_user(
        username='mine_staff', email='mine_staff@example.com', password='pass123', is_staff=True
    )


@pytest.fixture
def other_owner() -> User:
    return User.objects.create_user(
        username='mine_owner', email='mine_owner@example.com', password='pass123'
    )


@pytest.fixture
def student_user() -> User:
    return User.objects.create_user(
        username='mine_student', email='mine_student@example.com', password='pass123'
    )


@pytest.fixture
def staff_room(staff_user: User) -> Classroom:
    return Classroom.objects.create(name='Staff Room', owner=staff_user, invite_code='MNSTAFF')


@pytest.fixture
def foreign_room(other_owner: User, student_user: User) -> Classroom:
    room = Classroom.objects.create(name='Foreign Room', owner=other_owner, invite_code='MNFOREGN')
    ClassroomMember.objects.create(classroom=room, user=student_user, role='student')
    return room


def _ids(user: User, params: dict | None = None) -> set[str]:
    client = APIClient()
    client.force_authenticate(user)
    response = client.get(LIST_URL, params or {})
    assert response.status_code == 200
    return {item['uuid'] for item in response.json()['data']}


@pytest.mark.django_db
def test_staff_scope_mine_returns_only_own_classrooms(
    staff_user: User, staff_room: Classroom, foreign_room: Classroom
) -> None:
    assert _ids(staff_user, {'scope': 'mine'}) == {str(staff_room.uuid)}


@pytest.mark.django_db
def test_staff_without_scope_still_returns_all(
    staff_user: User, staff_room: Classroom, foreign_room: Classroom
) -> None:
    assert _ids(staff_user) == {str(staff_room.uuid), str(foreign_room.uuid)}


@pytest.mark.django_db
def test_student_scope_mine_matches_membership(
    student_user: User, staff_room: Classroom, foreign_room: Classroom
) -> None:
    assert _ids(student_user, {'scope': 'mine'}) == {str(foreign_room.uuid)}


@pytest.mark.django_db
def test_ta_scope_mine_includes_ta_classroom(
    other_owner: User, staff_room: Classroom
) -> None:
    ta = User.objects.create_user(
        username='mine_ta', email='mine_ta@example.com', password='pass123'
    )
    room = Classroom.objects.create(name='TA Room', owner=other_owner, invite_code='MNTAROOM')
    ClassroomMember.objects.create(classroom=room, user=ta, role='ta')
    assert _ids(ta, {'scope': 'mine'}) == {str(room.uuid)}
