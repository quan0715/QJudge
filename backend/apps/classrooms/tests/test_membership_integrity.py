import pytest
from uuid import uuid4

from rest_framework import status
from rest_framework.test import APIClient

from apps.classrooms.models import Classroom, ClassroomMember
from apps.users.models import User


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def classroom_owner() -> User:
    return User.objects.create_user(
        username="integrity_owner",
        email="integrity_owner@example.com",
        password="pass",
        role="teacher",
    )


@pytest.fixture
def classroom_ta() -> User:
    return User.objects.create_user(
        username="integrity_ta",
        email="integrity_ta@example.com",
        password="pass",
        role="teacher",
    )


@pytest.fixture
def student_user() -> User:
    return User.objects.create_user(
        username="integrity_student",
        email="integrity_student@example.com",
        password="pass",
        role="student",
    )


@pytest.fixture
def classroom(classroom_owner: User, classroom_ta: User) -> Classroom:
    classroom = Classroom.objects.create(
        name="Integrity Classroom",
        description="",
        owner=classroom_owner,
        invite_code=uuid4().hex[:8].upper(),
    )
    ClassroomMember.objects.create(classroom=classroom, user=classroom_ta, role="ta")
    return classroom


@pytest.mark.django_db
def test_add_members_skips_owner_and_keeps_ta_role(
    api_client: APIClient,
    classroom_owner: User,
    classroom_ta: User,
    student_user: User,
    classroom: Classroom,
) -> None:
    api_client.force_authenticate(user=classroom_owner)

    response = api_client.post(
        f"/api/v1/classrooms/{classroom.uuid}/members/",
        {
            "usernames": [
                classroom_owner.username,
                classroom_ta.username,
                student_user.username,
            ],
            "role": "student",
        },
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["added"] == [student_user.username]
    assert sorted(response.data["already_exists"]) == sorted(
        [classroom_owner.username, classroom_ta.username]
    )
    assert ClassroomMember.objects.get(classroom=classroom, user=classroom_owner).role == "teacher"
    assert ClassroomMember.objects.get(classroom=classroom, user=classroom_ta).role == "ta"
    assert ClassroomMember.objects.filter(classroom=classroom, user=student_user).exists()


@pytest.mark.django_db
def test_add_members_accepts_email_and_unicode_or_underscore_usernames(
    api_client: APIClient,
    classroom_owner: User,
    classroom: Classroom,
) -> None:
    unicode_user = User.objects.create_user(
        username="王小明",
        email="wang@example.com",
        password="pass",
        role="student",
    )
    underscored_user = User.objects.create_user(
        username="student_one",
        email="student_one@example.com",
        password="pass",
        role="student",
    )

    api_client.force_authenticate(user=classroom_owner)
    response = api_client.post(
        f"/api/v1/classrooms/{classroom.uuid}/members/",
        {
            "usernames": [
                unicode_user.username,
                underscored_user.email,
            ],
            "role": "student",
        },
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert sorted(response.data["added"]) == sorted([unicode_user.username, underscored_user.username])
    assert response.data["not_found"] == []
    assert ClassroomMember.objects.filter(classroom=classroom, user=unicode_user).exists()
    assert ClassroomMember.objects.filter(classroom=classroom, user=underscored_user).exists()


@pytest.mark.django_db
def test_join_preserves_creator_teacher_membership(
    api_client: APIClient,
    classroom_owner: User,
    classroom: Classroom,
) -> None:
    api_client.force_authenticate(user=classroom_owner)

    response = api_client.post(
        f"/api/v1/action-links/qj_cj_{classroom.invite_code}/redeem",
        {},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    assert ClassroomMember.objects.get(classroom=classroom, user=classroom_owner).role == "teacher"


@pytest.mark.django_db
def test_equal_teachers_can_handover_without_platform_role_changes(
    api_client, classroom, classroom_owner, student_user, classroom_ta,
):
    from apps.classrooms.models import ClassroomContest
    from apps.contests.models import Contest
    from apps.contests.permissions import can_manage_contest
    from apps.contests.services.participation import student_member_ids

    contest = Contest.objects.create(name="Handover", owner=classroom_owner)
    ClassroomContest.objects.create(classroom=classroom, contest=contest)
    base = f"/api/v1/classrooms/{classroom.uuid}/"
    members = base + "members/"
    payload = {"usernames": [student_user.username], "role": "teacher"}
    api_client.force_authenticate(classroom_ta)
    assert api_client.post(members, payload, format="json").status_code == 403
    assert api_client.delete(f"{members}{classroom_owner.pk}/").status_code == 403
    assert api_client.post(base + "invite-code/").status_code == 403
    api_client.force_authenticate(classroom_owner)
    assert api_client.post(members, payload, format="json").status_code == 200
    student_user.refresh_from_db()
    assert student_user.role == "student"
    assert can_manage_contest(student_user, contest)
    assert student_user.pk not in student_member_ids(contest)

    api_client.force_authenticate(student_user)
    assert api_client.patch(base, {"name": "Shared"}, format="json").status_code == 200
    assert api_client.delete(f"{members}{classroom_owner.pk}/").status_code == 200
    assert not can_manage_contest(classroom_owner, contest)
    classroom.refresh_from_db()
    assert classroom.owner_id == classroom_owner.pk
    api_client.force_authenticate(classroom_owner)
    assert api_client.get(base).status_code == 403
    assert api_client.get("/api/v1/classrooms/?scope=manage").json()["data"] == []


@pytest.mark.django_db
def test_last_teacher_cannot_leave_or_be_demoted(api_client, classroom, classroom_owner, classroom_ta):
    api_client.force_authenticate(classroom_owner)
    members = f"/api/v1/classrooms/{classroom.uuid}/members/"
    myself = f"{members}{classroom_owner.pk}/"
    assert api_client.delete(myself).status_code == 400
    for role in ("student", "ta"):
        assert api_client.patch(myself, {"role": role}, format="json").status_code == 400
    assert api_client.patch(f"{members}{classroom_ta.pk}/", {"role": "teacher"}, format="json").status_code == 200
    assert api_client.patch(myself, {"role": "student"}, format="json").status_code == 200
    assert api_client.delete(f"{members}{classroom_ta.pk}/").status_code == 403


@pytest.mark.django_db
def test_account_deletion_requires_another_teacher(classroom, classroom_owner, classroom_ta):
    from django.db import transaction
    from django.db.models import ProtectedError

    with pytest.raises(ProtectedError), transaction.atomic():
        classroom_owner.delete()
    classroom.memberships.filter(user=classroom_ta).update(role="teacher")
    classroom_owner.delete()
    classroom.refresh_from_db()
    assert classroom.owner_id is None
    assert classroom.memberships.get(role="teacher").user_id == classroom_ta.pk


@pytest.mark.django_db
def test_deleting_former_teacher_preserves_exams_and_grades(
    classroom, classroom_owner, classroom_ta, student_user, api_client,
):
    from apps.classrooms.models import ClassroomContest
    from apps.contests.models import Contest, ContestParticipant, ExamAnswer, ExamQuestion, ExamStatus
    from apps.contests.permissions import can_manage_contest
    from apps.contests.tests import bind_problem_to_contest
    from apps.problems.models import CodingProblem
    from apps.question_bank.models import QuestionAsset
    from apps.question_bank.question_assets import sync_exam_question_question_asset
    from apps.submissions.models import Submission

    paper = Contest.objects.create(owner=classroom_owner, contest_type="paper_exam")
    coding = Contest.objects.create(owner=classroom_owner, contest_type="coding")
    for exam in (paper, coding):
        ClassroomContest.objects.create(classroom=classroom, contest=exam)
    classroom.memberships.create(user=student_user, role="student")
    participant = ContestParticipant.objects.create(
        contest=paper, user=student_user, exam_status=ExamStatus.SUBMITTED,
    )
    question = ExamQuestion.objects.create(contest=paper, prompt="One?")
    asset = sync_exam_question_question_asset(exam_question=question)
    answer = ExamAnswer.objects.create(
        participant=participant, question=question, answer={"selected": "A"},
        score=8, graded_by=classroom_owner,
    )
    problem = CodingProblem.objects.create(slug="handover", created_by=classroom_owner)
    binding = bind_problem_to_contest(coding, problem)
    submission = Submission.objects.create(
        contest=coding, user=student_user, problem=problem, language="python",
        code="print(1)", status="AC", score=100,
    )
    private = QuestionAsset.objects.create(owner=classroom_owner, asset_type="coding")
    classroom.memberships.filter(user=classroom_ta).update(role="teacher")
    classroom.memberships.filter(user=classroom_owner).delete()
    classroom_owner.delete()

    api_client.force_authenticate(classroom_ta)
    for exam in (paper, coding):
        exam.refresh_from_db()
        assert exam.owner_id is None
        assert can_manage_contest(classroom_ta, exam)
        assert api_client.get(f"/api/v1/contests/{exam.pk}/").status_code == 200
    answer.refresh_from_db()
    assert answer.score == 8 and answer.answer == {"selected": "A"}
    assert answer.question.question_asset_id == asset.pk
    assert answer.participant.exam_status == ExamStatus.SUBMITTED
    binding.refresh_from_db()
    assert binding.question_asset.owner_id is None
    submission.refresh_from_db()
    assert submission.contest_id == coding.pk and submission.score == 100
    assert not QuestionAsset.objects.filter(pk=private.pk).exists()
