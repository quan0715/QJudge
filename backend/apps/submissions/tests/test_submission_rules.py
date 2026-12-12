from __future__ import annotations

from datetime import timedelta
from typing import Dict
from unittest.mock import Mock

import factory
import pytest
from django.urls import reverse
from django.utils import timezone
from pytest_mock import MockerFixture
from rest_framework.test import APIClient

from apps.classrooms.models import Classroom, ClassroomContest, ClassroomMember
from apps.contests.models import Contest, ContestParticipant, ExamStatus
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.problems.models import CodingProblem
from apps.submissions.models import Submission
from apps.users.models import User


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User

    username = factory.Sequence(lambda n: f"user{n}")
    email = factory.Sequence(lambda n: f"user{n}@example.com")
    role = "student"
    is_staff = False

    @factory.post_generation
    def password(self, create: bool, extracted: str | None, **kwargs: object) -> None:
        if not create:
            return
        raw_password = extracted or "password123"
        self.set_password(raw_password)
        self.save(update_fields=["password"])


class ProblemFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CodingProblem

    slug = factory.Sequence(lambda n: f"problem-{n}")
    created_by = factory.SubFactory(UserFactory, role="teacher")
    forbidden_keywords = factory.LazyFunction(list)
    required_keywords = factory.LazyFunction(list)


class ContestFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Contest

    name = factory.Sequence(lambda n: f"Contest {n}")
    owner = factory.SubFactory(UserFactory, role="teacher")
    status = "published"
    start_time = factory.LazyFunction(lambda: timezone.now() - timedelta(hours=1))
    end_time = factory.LazyFunction(lambda: timezone.now() + timedelta(hours=1))


class ContestParticipantFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ContestParticipant

    contest = factory.SubFactory(ContestFactory)
    user = factory.SubFactory(UserFactory)
    exam_status = ExamStatus.NOT_STARTED


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


def get_error_message(response) -> str:
    data = response.data or {}
    if "detail" in data:
        return str(data["detail"])
    error = data.get("error")
    if isinstance(error, dict):
        return str(error.get("message", ""))
    return ""


@pytest.fixture(autouse=True)
def run_on_commit_immediately(mocker: MockerFixture) -> None:
    mocker.patch("django.db.transaction.on_commit", side_effect=lambda func: func())


@pytest.fixture
def judge_mocks(mocker: MockerFixture) -> Dict[str, Mock]:
    mock = mocker.patch("apps.submissions.tasks.judge_submission.apply_async")
    return {"judge": mock}


@pytest.fixture(autouse=True)
def silence_contest_activity(mocker: MockerFixture) -> None:
    mocker.patch("apps.submissions.services.log_contest_activity")


def contest_problem(user: User, **problem_kwargs) -> tuple[Contest, CodingProblem]:
    contest = ContestFactory(status="published")
    problem = ProblemFactory(created_by=contest.owner, **problem_kwargs)
    ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=contest.owner, asset_type="coding", title="Test"),
    )
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS)
    return contest, problem


@pytest.mark.django_db
def test_forbidden_keyword_sets_kr_and_skips_judge(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest, problem = contest_problem(user, forbidden_keywords=["eval"])

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print(eval('1+1'))",
        },
        format="json",
    )

    assert response.status_code == 201
    submission = Submission.objects.get(id=response.data["id"])
    assert submission.status == "KR"
    assert "禁用關鍵字" in submission.error_message
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_required_keyword_missing_sets_kr(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest, problem = contest_problem(user, required_keywords=["import"])

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('hello')",
        },
        format="json",
    )

    assert response.status_code == 201
    submission = Submission.objects.get(id=response.data["id"])
    assert submission.status == "KR"
    assert "必須關鍵字" in submission.error_message
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_submission_without_contest_is_rejected(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory(role="teacher")
    problem = ProblemFactory(created_by=user)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 400
    assert not Submission.objects.exists()
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_contest_submission_rejected_when_not_published(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(status="draft")
    problem = ProblemFactory(created_by=contest.owner)
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 403
    assert "Contest is not published" in get_error_message(response)
    assert Submission.objects.count() == 0
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_contest_submission_rejected_before_start(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(
        status="published",
        start_time=timezone.now() + timedelta(hours=1),
        end_time=timezone.now() + timedelta(hours=2),
    )
    problem = ProblemFactory(created_by=contest.owner)
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 403
    assert "Contest has not started yet" in get_error_message(response)
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_contest_submission_rejected_after_end(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(
        status="published",
        start_time=timezone.now() - timedelta(hours=2),
        end_time=timezone.now() - timedelta(hours=1),
    )
    problem = ProblemFactory(created_by=contest.owner)
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 403
    assert "Contest has ended" in get_error_message(response)
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_contest_submission_requires_a_started_attempt(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(status="published")
    problem = ProblemFactory(created_by=contest.owner)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 403
    # No attempt record: the user never checked in or started. There is no
    # registration step the message could point them to.
    assert "not started this exam" in get_error_message(response).lower()
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "exam_status, expected_snippet",
    [
        (ExamStatus.NOT_STARTED, "start the exam"),
        (ExamStatus.PAUSED, "paused"),
        (ExamStatus.LOCKED, "locked"),
        (ExamStatus.SUBMITTED, "finished"),
    ],
)
def test_contest_submission_blocked_by_exam_state(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
    exam_status: str,
    expected_snippet: str,
) -> None:
    user = UserFactory()
    contest = ContestFactory(status="published", cheat_detection_enabled=True)
    problem = ProblemFactory(created_by=contest.owner)
    ContestParticipantFactory(contest=contest, user=user, exam_status=exam_status)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 403
    assert expected_snippet in get_error_message(response).lower()
    judge_mocks["judge"].assert_not_called()


@pytest.mark.django_db
def test_contest_submission_allows_not_started_when_exam_mode_disabled(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(status="published", cheat_detection_enabled=False)
    problem = ProblemFactory(created_by=contest.owner)
    ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=contest.owner, asset_type="coding", title="Test"),
    )
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.NOT_STARTED)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 201
    submission = Submission.objects.get(id=response.data["id"])
    judge_mocks["judge"].assert_called_once_with(args=[submission.id], queue="high_priority")


@pytest.mark.django_db
def test_contest_submission_privileged_bypasses_restrictions(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    admin = UserFactory(role="admin", is_staff=True)
    contest = ContestFactory(status="draft")
    problem = ProblemFactory(created_by=contest.owner)
    ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=contest.owner, asset_type="coding", title="Test"),
    )

    api_client.force_authenticate(user=admin)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 201
    submission = Submission.objects.get(id=response.data["id"])
    judge_mocks["judge"].assert_called_once_with(args=[submission.id], queue="high_priority")


@pytest.mark.django_db
def test_contest_submission_triggers_judge(
    api_client: APIClient,
    judge_mocks: Dict[str, Mock],
) -> None:
    user = UserFactory()
    contest = ContestFactory(status="published")
    problem = ProblemFactory(created_by=contest.owner)
    ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=contest.owner, asset_type="coding", title="Test"),
    )
    ContestParticipantFactory(contest=contest, user=user, exam_status=ExamStatus.IN_PROGRESS)

    api_client.force_authenticate(user=user)
    response = api_client.post(
        reverse("submissions:submission-list"),
        {
            "problem": problem.id,
            "contest": contest.id,
            "language": "python",
            "code": "print('ok')",
        },
        format="json",
    )

    assert response.status_code == 201
    submission = Submission.objects.get(id=response.data["id"])
    judge_mocks["judge"].assert_called_once_with(args=[submission.id], queue="high_priority")


@pytest.mark.django_db
def test_classroom_manager_can_view_classroom_bound_submission_detail(
    api_client: APIClient,
) -> None:
    contest_owner = UserFactory(role="teacher")
    classroom_owner = UserFactory(role="teacher")
    classroom_ta = UserFactory(role="teacher")
    student = UserFactory(role="student")

    contest = ContestFactory(owner=contest_owner, status="published")
    classroom = Classroom.objects.create(
        name="Submission ACL Classroom",
        owner=classroom_owner,
        invite_code="SUBACL01",
    )
    ClassroomContest.objects.create(classroom=classroom, contest=contest)
    ClassroomMember.objects.create(classroom=classroom, user=classroom_ta, role="ta")
    ClassroomMember.objects.create(classroom=classroom, user=student, role="student")
    ContestParticipantFactory(contest=contest, user=student, exam_status=ExamStatus.IN_PROGRESS)

    problem = ProblemFactory(created_by=contest_owner)
    submission = Submission.objects.create(
        user=student,
        problem=problem,
        contest=contest,
        language="python",
        code="print('ok')",
        status="AC",
        score=100,
    )

    api_client.force_authenticate(user=classroom_ta)
    response = api_client.get(reverse("submissions:submission-detail", args=[submission.id]))

    assert response.status_code == 200
    assert str(response.data["id"]) == str(submission.id)


@pytest.mark.django_db
def test_unrelated_teacher_cannot_view_submission_detail(
    api_client: APIClient,
) -> None:
    """A teacher with no relation to the contest, problem, or classroom must
    NOT be able to read another user's submission code."""
    contest_owner = UserFactory(role="teacher")
    unrelated_teacher = UserFactory(role="teacher")
    student = UserFactory(role="student")

    contest = ContestFactory(owner=contest_owner, status="published")
    ContestParticipantFactory(contest=contest, user=student, exam_status=ExamStatus.IN_PROGRESS)

    problem = ProblemFactory(created_by=contest_owner)
    submission = Submission.objects.create(
        user=student,
        problem=problem,
        contest=contest,
        language="python",
        code="print('secret')",
        status="AC",
        score=100,
    )

    api_client.force_authenticate(user=unrelated_teacher)
    response = api_client.get(reverse("submissions:submission-detail", args=[submission.id]))

    assert response.status_code == 403


@pytest.mark.django_db
def test_contest_and_problem_creators_outside_classroom_cannot_view_submission_detail(
    api_client: APIClient,
) -> None:
    """Only the classroom grants access to a contest submission, not creator fields."""
    contest_creator = UserFactory(role="teacher")
    problem_creator = UserFactory(role="teacher")
    classroom_owner = UserFactory(role="teacher")
    student = UserFactory(role="student")

    contest = ContestFactory(owner=contest_creator, status="published")
    classroom = Classroom.objects.create(name="Creator ACL", owner=classroom_owner, invite_code="CRTACL01")
    ClassroomContest.objects.create(classroom=classroom, contest=contest)
    ClassroomMember.objects.create(classroom=classroom, user=student, role="student")
    submission = Submission.objects.create(
        user=student,
        problem=ProblemFactory(created_by=problem_creator),
        contest=contest,
        language="python",
        code="print('secret')",
        status="AC",
        score=100,
    )

    for creator in (contest_creator, problem_creator):
        api_client.force_authenticate(user=creator)
        response = api_client.get(reverse("submissions:submission-detail", args=[submission.id]))
        assert response.status_code == 403, creator.username


@pytest.mark.django_db
def test_teacher_taking_a_contest_cannot_see_hidden_case_data(
    api_client: APIClient,
) -> None:
    """Hidden test data is for contest managers, not for every account with the teacher role."""
    classroom_owner = UserFactory(role="teacher")
    teacher_as_student = UserFactory(role="teacher")
    contest = ContestFactory(owner=classroom_owner, status="published")
    classroom = Classroom.objects.create(name="Hidden ACL", owner=classroom_owner, invite_code="HIDACL01")
    ClassroomContest.objects.create(classroom=classroom, contest=contest)
    ClassroomMember.objects.create(classroom=classroom, user=teacher_as_student, role="student")
    problem = ProblemFactory(created_by=classroom_owner)
    hidden_case = problem.test_cases.create(
        input_data="secret in", output_data="secret out", is_hidden=True, weight_percent=100,
    )
    submission = Submission.objects.create(
        user=teacher_as_student,
        problem=problem,
        contest=contest,
        language="python",
        code="print('x')",
        status="WA",
        score=0,
    )
    submission.results.create(test_case=hidden_case, status="WA", is_hidden=True)

    api_client.force_authenticate(user=teacher_as_student)
    response = api_client.get(reverse("submissions:submission-detail", args=[submission.id]))

    assert response.status_code == 200
    result = response.data["results"][0]
    assert result["is_hidden"] is True
    assert result["input"] is None
    assert result["expected_output"] is None


@pytest.mark.django_db
def test_individual_exam_teacher_can_preview_but_not_submit_a_draft():
    from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy

    contest = ContestFactory(status="draft", individual_duration_minutes=30)
    classroom = Classroom.objects.create(name="Preview", owner=contest.owner, invite_code="PREVIEW1")
    ClassroomContest.objects.create(classroom=classroom, contest=contest)
    problem = ProblemFactory(created_by=contest.owner)
    binding = ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=contest.owner, asset_type="coding", title="Preview"),
    )
    assert SubmissionAccessPolicy.enforce_problem_access(contest.owner, problem, contest, test_run=True) == binding
    with pytest.raises(SubmissionAccessError):
        SubmissionAccessPolicy.enforce_problem_access(contest.owner, problem, contest)
