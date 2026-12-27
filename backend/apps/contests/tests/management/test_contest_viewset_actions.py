from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.contests.models import Contest, ContestParticipant, ContestActivity, ExamStatus
from apps.contests.tests import bind_problem_to_contest
from apps.question_bank.models import ContestQuestionBinding
from apps.contests.views import contest as contest_view_module
from apps.problems.models import CodingProblem
from apps.question_bank.models import QuestionAsset, QuestionBank, QuestionBankMembership
from apps.question_bank.question_assets import create_question_asset, ensure_question_bank_membership
from apps.users.models import User, UserProfile
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates


def _create_problem(title: str, owner: User, **kwargs) -> CodingProblem:
    return CodingProblem.objects.create(
        slug=f"{title.lower().replace(' ', '-')}-{uuid4().hex[:8]}",
        created_by=owner,
        **kwargs,
    )


def _create_coding_bank_item(
    *,
    bank: QuestionBank,
    owner: User,
    title: str,
    prompt: str = "prompt",
    score: int = 100,
    difficulty: str = "easy",
    test_cases: list[dict] | None = None,
) -> tuple[QuestionAsset, QuestionBankMembership]:
    asset = create_question_asset(
        owner=owner,
        asset_type=QuestionAsset.AssetType.CODING,
        title=title,
        prompt=prompt,
        payload={
            "score": score,
            "order": 0,
            "difficulty": difficulty,
            "time_limit": 1000,
            "memory_limit": 128,
            "description": prompt,
            "input_description": "in",
            "output_description": "out",
            "hint": "",
            "test_cases": test_cases or [
                {
                    "input_data": "1",
                    "output_data": "1",
                    "is_sample": True,
                    "weight_percent": 100,
                    "order": 0,
                },
            ],
            "language_configs": [],
            "forbidden_keywords": [],
            "required_keywords": [],
        },
    )
    membership = ensure_question_bank_membership(
        bank=bank,
        question_asset=asset,
        order=0,
        actor=owner,
    )
    return asset, membership


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def owner() -> User:
    return User.objects.create_user(
        username="owner_view_actions",
        email="owner_view_actions@example.com",
        password="testpass123",
        role="teacher",
    )


@pytest.fixture
def student() -> User:
    return User.objects.create_user(
        username="student_view_actions",
        email="student_view_actions@example.com",
        password="testpass123",
        role="student",
    )


@pytest.fixture
def other_teacher() -> User:
    return User.objects.create_user(
        username="other_teacher_view_actions",
        email="other_teacher_view_actions@example.com",
        password="testpass123",
        role="teacher",
    )


@pytest.fixture
def contest(owner: User) -> Contest:
    now = timezone.now()
    return create_contest_in_classroom(
        name="Contest View Actions",
        owner=owner,
        status="published",
        start_time=now - timedelta(hours=1),
        end_time=now + timedelta(hours=1),
    )


@pytest.mark.django_db
def test_global_contest_create_requires_classroom_context(
    api_client: APIClient,
    owner: User,
) -> None:
    api_client.force_authenticate(user=owner)

    response = api_client.post(
        "/api/v1/contests/",
        {"name": "Unbound contest", "contest_type": "paper_exam"},
        format="json",
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["error"]["code"] == "contest_requires_classroom_binding"
    assert not Contest.objects.filter(name="Unbound contest").exists()


@pytest.mark.django_db
def test_partial_update_logs_activity(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    api_client.force_authenticate(user=owner)

    response = api_client.patch(
        f"/api/v1/contests/{contest.id}/",
        {"name": "Renamed Contest"},
        format="json",
    )

    assert response.status_code == status.HTTP_200_OK
    contest.refresh_from_db()
    assert contest.name == "Renamed Contest"
    assert ContestActivity.objects.filter(
        contest=contest,
        user=owner,
        action_type="update_contest",
    ).exists()

@pytest.mark.django_db
def test_retrieve_does_not_submit_when_contest_ended(
    api_client: APIClient,
    contest: Contest,
    student: User,
) -> None:
    contest.end_time = timezone.now() - timedelta(minutes=1)
    contest.save(update_fields=["end_time"])

    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.IN_PROGRESS,
    )

    api_client.force_authenticate(user=student)
    response = api_client.get(f"/api/v1/contests/{contest.id}/")

    assert response.status_code == status.HTTP_200_OK
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.IN_PROGRESS
    assert participant.left_at is None


@pytest.mark.django_db
def test_toggle_status_published_to_draft_and_back(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    contest.results_published = True
    contest.save(update_fields=["results_published"])
    api_client.force_authenticate(user=owner)

    first = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")
    second = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")

    assert first.status_code == status.HTTP_200_OK
    assert first.data["status"] == "draft"
    contest.refresh_from_db()
    assert contest.results_published is False
    assert second.status_code == status.HTTP_200_OK
    assert second.data["status"] == "published"


@pytest.mark.django_db
def test_toggle_status_rejects_publish_without_schedule(
    api_client: APIClient,
    owner: User,
) -> None:
    contest = create_contest_in_classroom(
        name="Draft Without Schedule",
        owner=owner,
        status="draft",
    )
    api_client.force_authenticate(user=owner)

    response = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["error"] == "Start time and end time are required before publishing."


@pytest.mark.django_db
def test_classroom_ta_can_destroy_contest(
    api_client: APIClient,
    contest: Contest,
    other_teacher: User,
) -> None:
    enrol_candidates(contest, other_teacher, role="ta")
    api_client.force_authenticate(user=other_teacher)

    response = api_client.delete(f"/api/v1/contests/{contest.id}/")

    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not Contest.objects.filter(id=contest.id).exists()


@pytest.mark.django_db
def test_owner_can_destroy_contest(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    api_client.force_authenticate(user=owner)

    response = api_client.delete(f"/api/v1/contests/{contest.id}/")

    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not Contest.objects.filter(id=contest.id).exists()


@pytest.mark.django_db
def test_owner_can_list_participants(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
) -> None:
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student)
    UserProfile.objects.update_or_create(
        user=student,
        defaults={"display_name": "Student Display"},
    )
    api_client.force_authenticate(user=owner)

    response = api_client.get(f"/api/v1/contests/{contest.id}/participants/")

    assert response.status_code == status.HTTP_200_OK
    assert len(response.data) == 1
    assert response.data[0]["user"]["id"] == student.id
    assert response.data[0]["display_name"] == "Student Display"
    assert response.data[0]["account_role"] == student.role
    assert response.data[0]["auth_provider"] == student.auth_provider


@pytest.mark.django_db
def test_unlock_and_update_and_reopen_participant(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
) -> None:
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.LOCKED,
        locked_at=timezone.now(),
        violation_count=2,
        lock_reason="manual lock",
    )
    api_client.force_authenticate(user=owner)

    unlocked = api_client.post(
        f"/api/v1/contests/{contest.id}/unlock_participant/",
        {"user_id": student.id},
        format="json",
    )
    assert unlocked.status_code == status.HTTP_200_OK
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.PAUSED
    assert participant.locked_at is None

    updated = api_client.patch(
        f"/api/v1/contests/{contest.id}/update_participant/",
        {"user_id": student.id, "exam_status": ExamStatus.SUBMITTED, "lock_reason": "done"},
        format="json",
    )
    assert updated.status_code == status.HTTP_200_OK
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.SUBMITTED
    assert participant.lock_reason == "done"

    reopened = api_client.post(
        f"/api/v1/contests/{contest.id}/reopen_exam/",
        {"user_id": student.id},
        format="json",
    )
    assert reopened.status_code == status.HTTP_200_OK
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.PAUSED


@pytest.mark.django_db
def test_participant_management_returns_not_found_for_missing_participant(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    api_client.force_authenticate(user=owner)

    unlock = api_client.post(
        f"/api/v1/contests/{contest.id}/unlock_participant/",
        {"user_id": 999999},
        format="json",
    )
    assert unlock.status_code == status.HTTP_404_NOT_FOUND

    update = api_client.patch(
        f"/api/v1/contests/{contest.id}/update_participant/",
        {"user_id": 999999, "exam_status": ExamStatus.PAUSED},
        format="json",
    )
    assert update.status_code == status.HTTP_404_NOT_FOUND

    reopen = api_client.post(
        f"/api/v1/contests/{contest.id}/reopen_exam/",
        {"user_id": 999999},
        format="json",
    )
    assert reopen.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_reopen_exam_rejects_non_submitted_participant(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
) -> None:
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.IN_PROGRESS,
    )
    api_client.force_authenticate(user=owner)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/reopen_exam/",
        {"user_id": student.id},
        format="json",
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["success"] is False


@pytest.mark.django_db
def test_create_problem_via_title_and_duplicate_via_problem_id(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    """ContestProblemViewSet: POST /problems/ (title mode) and POST /problems/duplicate/ (binding-based)."""
    source_problem = _create_problem("Source Problem", owner)

    api_client.force_authenticate(user=owner)

    # Duplicate via problem_id
    by_problem_id = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/duplicate/",
        {"problem_id": str(source_problem.id)},
        format="json",
    )
    assert by_problem_id.status_code == status.HTTP_201_CREATED
    source_problem.refresh_from_db()
    assert source_problem.question_asset_id is not None
    assert str(by_problem_id.data["question_asset_id"]) != str(source_problem.question_asset_id)

    # Create via title
    by_title = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/",
        {"title": "new title problem"},
        format="json",
    )
    assert by_title.status_code == status.HTTP_201_CREATED


@pytest.mark.django_db
def test_import_from_bank_creates_problem_copy(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    """ContestProblemViewSet: POST /problems/import-from-bank/ with items array (binding-based)."""
    bank = QuestionBank.objects.create(
        owner=owner,
        name="Coding Bank",
        category=QuestionBank.Category.CODING,
    )
    _asset, membership = _create_coding_bank_item(
        bank=bank,
        owner=owner,
        title="Bank Coding Question",
        prompt="Use source problem",
        score=100,
        test_cases=[
            {"input_data": "1", "output_data": "1", "is_sample": True, "weight_percent": 100, "order": 0},
        ],
    )

    api_client.force_authenticate(user=owner)

    copied = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/import-from-bank/",
        {
            "items": [
                {
                    "question_bank_id": str(bank.uuid),
                    "question_id": str(membership.id),
                    "max_score": 45,
                },
            ],
        },
        format="json",
    )
    assert copied.status_code == status.HTTP_201_CREATED

    from apps.question_bank.models import ContestQuestionBinding
    binding = ContestQuestionBinding.objects.get(
        contest=contest, source_question_id=membership.id,
    )
    assert binding.coding_problem.question_asset.title == "Bank Coding Question"
    assert binding.score == 45
    assert binding.source_question_id == membership.id
    assert binding.source_mode == "copy"
    assert str(binding.source_bank_id) == str(bank.uuid)
    assert binding.source_bank_name == bank.name


@pytest.mark.django_db
def test_import_from_asset_only_bank_creates_problem_from_membership(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    bank = QuestionBank.objects.create(
        owner=owner,
        name="Asset Only Coding Bank",
        category=QuestionBank.Category.CODING,
    )
    asset = create_question_asset(
        owner=owner,
        asset_type=QuestionAsset.AssetType.CODING,
        title="Asset Only Coding Question",
        prompt="desc",
        payload={
            "score": 100,
            "order": 0,
            "difficulty": "easy",
            "time_limit": 900,
            "memory_limit": 64,
            "description": "desc",
            "input_description": "in",
            "output_description": "out",
            "hint": "",
            "test_cases": [
                {"input_data": "1", "output_data": "1", "is_sample": True, "weight_percent": 100, "order": 0},
            ],
            "language_configs": [],
            "forbidden_keywords": [],
            "required_keywords": [],
        },
    )
    membership = ensure_question_bank_membership(
        bank=bank,
        question_asset=asset,
        order=0,
        actor=owner,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/import-from-bank/",
        {
            "items": [
                {
                    "question_bank_id": str(bank.uuid),
                    "question_id": str(membership.id),
                    "max_score": 45,
                },
            ],
        },
        format="json",
    )

    assert response.status_code == status.HTTP_201_CREATED
    binding = ContestQuestionBinding.objects.get(
        contest=contest,
        source_question_id=membership.id,
    )
    assert binding.coding_problem.question_asset_id == asset.id
    assert binding.coding_problem.question_asset.title == "Asset Only Coding Question"
    assert binding.score == 45
    assert binding.source_mode == "copy"
    assert binding.source_question_id == membership.id


@pytest.mark.django_db
def test_import_from_bank_materializes_coding_ext(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    """ContestProblemViewSet: POST /problems/import-from-bank/ materializes coding extension data (binding-based)."""
    bank = QuestionBank.objects.create(
        owner=owner,
        name="Coding Bank Materialize",
        category=QuestionBank.Category.CODING,
    )
    _asset, membership = _create_coding_bank_item(
        bank=bank,
        owner=owner,
        title="Materialized Coding Question",
        prompt="prompt",
        difficulty="easy",
        score=100,
        test_cases=[
            {"input_data": "1", "output_data": "1", "is_sample": True, "weight_percent": 40, "order": 0},
            {"input_data": "2", "output_data": "2", "is_sample": False, "weight_percent": 60, "order": 1},
        ],
    )

    api_client.force_authenticate(user=owner)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/import-from-bank/",
        {
            "items": [
                {
                    "question_bank_id": str(bank.uuid),
                    "question_id": str(membership.id),
                },
            ],
        },
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED

    from apps.question_bank.models import ContestQuestionBinding
    binding = ContestQuestionBinding.objects.get(
        contest=contest, source_question_id=membership.id,
    )
    assert binding.source_mode == "copy"
    weights = list(
        binding.coding_problem.test_cases.order_by("order").values_list("weight_percent", flat=True)
    )
    assert weights == [40, 60]


@pytest.mark.django_db
def test_import_from_bank_rejects_non_membership_question_id(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    bank = QuestionBank.objects.create(
        owner=owner,
        name="Coding Bank Non Membership Reject",
        category=QuestionBank.Category.CODING,
    )
    asset, _membership = _create_coding_bank_item(
        bank=bank,
        owner=owner,
        title="Non Membership ID Reject",
        prompt="non-membership",
        score=100,
        test_cases=[
            {"input_data": "1", "output_data": "1", "is_sample": True, "weight_percent": 100, "order": 0},
        ],
    )

    api_client.force_authenticate(user=owner)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/import-from-bank/",
        {
            "items": [
                {
                    "question_bank_id": str(bank.uuid),
                    "question_id": str(asset.id),
                },
            ],
        },
        format="json",
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_update_contest_problem_score_action(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    problem = _create_problem("Score Update", owner)
    binding = bind_problem_to_contest(contest, problem, order=0, score=20)

    api_client.force_authenticate(user=owner)
    response = api_client.patch(
        f"/api/v1/contests/{contest.id}/problems/{binding.id}/score/",
        {"max_score": 35},
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["max_score"] == 35
    assert response.data["score"] == 35

    invalid = api_client.patch(
        f"/api/v1/contests/{contest.id}/problems/{binding.id}/score/",
        {"max_score": 0},
        format="json",
    )
    assert invalid.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_contest_problem_retrieve_by_binding_id(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    problem = _create_problem("Retrieve via binding id", owner)
    binding = bind_problem_to_contest(contest, problem, order=0)

    api_client.force_authenticate(user=owner)
    response = api_client.get(f"/api/v1/contests/{contest.id}/problems/{binding.id}/")

    assert response.status_code == status.HTTP_200_OK
    assert str(response.data["binding_id"]) == str(binding.id)
    assert response.data["id"] == str(problem.id)


@pytest.mark.django_db
def test_contest_problem_destroy_cleans_orphan_asset(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    """When a coding problem has no bank membership and its last binding is
    removed, both the CodingProblem and QuestionAsset should be deleted."""
    from apps.question_bank.models import ContestQuestionBinding, QuestionAsset, QuestionBankMembership

    problem = _create_problem("Orphan cleanup test", owner)
    # Create QuestionAsset for the problem
    asset = QuestionAsset.objects.create(
        owner=owner,
        asset_type=QuestionAsset.AssetType.CODING,
        title="Orphan cleanup test",
    )
    problem.question_asset = asset
    problem.save(update_fields=["question_asset"])

    binding = ContestQuestionBinding.objects.create(
        contest=contest,
        question_asset=asset,
        coding_problem=problem,
        binding_type=QuestionAsset.AssetType.CODING,
        order=0,
        score=100,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.delete(f"/api/v1/contests/{contest.id}/problems/{binding.id}/")

    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not ContestQuestionBinding.objects.filter(id=binding.id).exists()
    assert not CodingProblem.objects.filter(id=problem.id).exists()
    assert not QuestionAsset.objects.filter(id=asset.id).exists()


@pytest.mark.django_db
def test_contest_problem_destroy_keeps_asset_when_in_bank(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    """When a coding problem belongs to a question bank, destroy only removes
    the binding; the CodingProblem and QuestionAsset must survive."""
    from apps.question_bank.models import (
        ContestQuestionBinding, QuestionAsset, QuestionBank, QuestionBankMembership,
    )

    problem = _create_problem("Bank member test", owner)
    asset = QuestionAsset.objects.create(
        owner=owner,
        asset_type=QuestionAsset.AssetType.CODING,
        title="Bank member test",
    )
    problem.question_asset = asset
    problem.save(update_fields=["question_asset"])

    bank = QuestionBank.objects.create(name="Test Bank", owner=owner)
    QuestionBankMembership.objects.create(bank=bank, question_asset=asset)

    binding = ContestQuestionBinding.objects.create(
        contest=contest,
        question_asset=asset,
        coding_problem=problem,
        binding_type=QuestionAsset.AssetType.CODING,
        order=0,
        score=100,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.delete(f"/api/v1/contests/{contest.id}/problems/{binding.id}/")

    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not ContestQuestionBinding.objects.filter(id=binding.id).exists()
    # Problem and asset should still exist
    assert CodingProblem.objects.filter(id=problem.id).exists()
    assert QuestionAsset.objects.filter(id=asset.id).exists()


@pytest.mark.django_db
def test_contest_question_mutations_allowed_after_an_attempt(
    api_client: APIClient,
    owner: User,
    student: User,
    contest: Contest,
) -> None:
    contest.contest_type = "paper_exam"
    contest.save(update_fields=["contest_type"])
    problem = _create_problem("Locked Contest Problem", owner)
    binding = bind_problem_to_contest(contest, problem, order=0, score=20)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(
        contest=contest,
        user=student,
        started_at=timezone.now(),
        exam_status=ExamStatus.IN_PROGRESS,
    )

    api_client.force_authenticate(user=owner)

    add_resp = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/",
        {"title": "Added After Start"},
        format="json",
    )
    assert add_resp.status_code != status.HTTP_409_CONFLICT
    assert "CONTEST_QUESTION_EDIT_LOCKED" not in str(add_resp.data)

    reorder_resp = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/reorder/",
        {"orders": [{"id": binding.id, "order": 0}]},
        format="json",
    )
    assert reorder_resp.status_code == status.HTTP_200_OK

    score_resp = api_client.patch(
        f"/api/v1/contests/{contest.id}/problems/{binding.id}/score/",
        {"max_score": 30},
        format="json",
    )
    assert score_resp.status_code == status.HTTP_200_OK
    binding.refresh_from_db()
    assert binding.score == 30


@pytest.mark.django_db
def test_reorder_problems_updates_and_normalizes_order(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

    p1 = _create_problem("P1", owner)
    p2 = _create_problem("P2", owner)

    asset1 = QuestionAsset.objects.create(
        owner=owner, asset_type=QuestionAsset.AssetType.CODING, title="P1",
    )
    asset2 = QuestionAsset.objects.create(
        owner=owner, asset_type=QuestionAsset.AssetType.CODING, title="P2",
    )

    # Create bindings via ContestQuestionBinding (primary store)
    b1 = ContestQuestionBinding.objects.create(
        contest=contest, question_asset=asset1, coding_problem=p1,
        binding_type=QuestionAsset.AssetType.CODING, order=0, score=100,
    )
    b2 = ContestQuestionBinding.objects.create(
        contest=contest, question_asset=asset2, coding_problem=p2,
        binding_type=QuestionAsset.AssetType.CODING, order=1, score=100,
    )
    api_client.force_authenticate(user=owner)

    no_orders = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/reorder/",
        {"orders": []},
        format="json",
    )
    assert no_orders.status_code == status.HTTP_400_BAD_REQUEST

    reordered = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/reorder/",
        {"orders": [{"id": str(b1.id), "order": 1}, {"id": str(b2.id), "order": 0}]},
        format="json",
    )
    assert reordered.status_code == status.HTTP_200_OK
    b1.refresh_from_db()
    b2.refresh_from_db()
    assert b2.order == 0
    assert b1.order == 1


@pytest.mark.django_db
def test_contest_detail_reports_exam_attempts(
    api_client: APIClient,
    owner: User,
    student: User,
    contest: Contest,
) -> None:
    contest.contest_type = "paper_exam"
    contest.save(update_fields=["contest_type"])
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(
        contest=contest,
        user=student,
        started_at=timezone.now(),
        exam_status=ExamStatus.IN_PROGRESS,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.get(f"/api/v1/contests/{contest.id}/")
    assert response.status_code == status.HTTP_200_OK
    assert response.data["has_exam_attempts"] is True
    assert "question_edit_locked" not in response.data
    assert "question_edit_lock_trigger" not in response.data
    assert "question_edit_locked_at" not in response.data


@pytest.mark.django_db
def test_contest_list_omits_exam_attempt_metadata(
    api_client: APIClient,
    owner: User,
    contest: Contest,
) -> None:
    api_client.force_authenticate(user=owner)

    response = api_client.get("/api/v1/contests/")

    assert response.status_code == status.HTTP_200_OK
    rows = response.data.get("results", response.data)
    row = next(item for item in rows if str(item["id"]) == str(contest.id))
    assert "has_exam_attempts" not in row
    assert "question_edit_locked" not in row
    assert "question_edit_lock_trigger" not in row
    assert "question_edit_locked_at" not in row


@pytest.mark.django_db
def test_export_results_generates_csv_with_problem_cells(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    result = SimpleNamespace(
        problems=[
            {"id": 1, "order": 0, "label": "A", "title": "Sum"},
            {"id": 2, "order": 1, "title": "Sort"},
        ],
        standings=[
            {
                "rank": 1,
                "user": {"username": "alice", "email": "alice@example.com"},
                "display_name": "Alice",
                "solved": 1,
                "total_score": 100,
                "time": 5,
                "problems": {
                    1: {"status": "AC", "tries": 2, "time": 5},
                    2: {"status": "WA", "tries": 3, "time": 0},
                },
            }
        ],
    )
    monkeypatch.setattr(contest_view_module.ScoreboardService, "calculate", staticmethod(lambda *_a, **_k: result))
    api_client.force_authenticate(user=owner)

    response = api_client.get(f"/api/v1/contests/{contest.id}/export_results/")

    assert response.status_code == status.HTTP_200_OK
    assert "text/csv" in response["Content-Type"]
    assert response.content.decode("utf-8").count("\ufeff") == 1
    csv_body = response.content.decode("utf-8-sig")
    assert "A (Sum)" in csv_body
    assert "B (Sort)" in csv_body
    assert "AC (2 tries, 5m)" in csv_body
    assert "WA (3 tries)" in csv_body


@pytest.mark.django_db
def test_download_returns_400_on_export_validation_error(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _raise_validation(*args, **kwargs):
        from apps.contests.services.export_service import ExportValidationError
        raise ExportValidationError("invalid export options")

    monkeypatch.setattr(contest_view_module, "build_contest_download_response", _raise_validation)
    api_client.force_authenticate(user=owner)

    response = api_client.get(f"/api/v1/contests/{contest.id}/download/?scale=1.0")

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["error"] == "Export validation failed"


@pytest.mark.django_db
def test_download_returns_500_on_unexpected_exception(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _raise_unexpected(*args, **kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr(contest_view_module, "build_contest_download_response", _raise_unexpected)
    api_client.force_authenticate(user=owner)

    response = api_client.get(f"/api/v1/contests/{contest.id}/download/?scale=1.0")

    assert response.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert response.data["error"] == "Failed to generate file"


@pytest.mark.django_db
def test_paper_report_access_before_and_after_publication(api_client, owner, student, contest, mocker):
    contest.contest_type = "paper_exam"
    contest.results_published = False
    contest.save(update_fields=["contest_type", "results_published"])
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.SUBMITTED)
    render = mocker.patch("apps.contests.services.export_service.render_student_report_pdf", return_value=b"pdf")
    base = f"/api/v1/contests/{contest.id}/"
    staff_url = f"{base}participants/{student.id}/report/"

    api_client.force_authenticate(user=student)
    assert api_client.get(staff_url).status_code == status.HTTP_403_FORBIDDEN
    render.assert_not_called()
    for published in (False, True):
        contest.results_published = published
        contest.save(update_fields=["results_published"])
        assert api_client.get(base + "my_report/").status_code == status.HTTP_200_OK
        render.assert_called_once_with(
            contest, student, "zh-TW", 1.0, include_grading=published, staff_copy=False,
        )
        render.reset_mock()

    api_client.force_authenticate(user=owner)
    assert api_client.get(staff_url, {"language": "en", "scale": "0.9"}).status_code == status.HTTP_200_OK
    render.assert_called_once_with(contest, student, "en", 0.9, include_grading=True, staff_copy=True)


@pytest.mark.django_db
def test_participant_report_error_paths(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    api_client.force_authenticate(user=owner)

    user_not_found = api_client.get(f"/api/v1/contests/{contest.id}/participants/999999/report/?scale=1.0")
    assert user_not_found.status_code == status.HTTP_404_NOT_FOUND

    not_participant = api_client.get(
        f"/api/v1/contests/{contest.id}/participants/{student.id}/report/?scale=1.0"
    )
    assert not_participant.status_code == status.HTTP_404_NOT_FOUND

    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.SUBMITTED)

    def _raise_report(*args, **kwargs):
        raise RuntimeError("report failed")

    monkeypatch.setattr(contest_view_module, "build_student_report_response", _raise_report)
    report_failed = api_client.get(
        f"/api/v1/contests/{contest.id}/participants/{student.id}/report/?scale=1.0"
    )
    assert report_failed.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert report_failed.data["error"] == "Failed to generate report"


@pytest.mark.django_db
def test_my_report_returns_500_when_report_generation_fails(
    api_client: APIClient,
    contest: Contest,
    student: User,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.SUBMITTED)

    def _raise_report(*args, **kwargs):
        raise RuntimeError("personal report failed")

    monkeypatch.setattr(contest_view_module, "build_student_report_response", _raise_report)
    api_client.force_authenticate(user=student)

    response = api_client.get(f"/api/v1/contests/{contest.id}/my_report/?scale=1.0")

    assert response.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert response.data["error"] == "Failed to generate report"


# ---------------------------------------------------------------------------
# Lifecycle permission tests: classroom owners and TAs alike
# ---------------------------------------------------------------------------

@pytest.fixture
def co_owner_user(contest: Contest) -> User:
    u = User.objects.create_user(
        username="lifecycle_co_owner",
        email="lifecycle_co_owner@example.com",
        password="pass",
        role="teacher",
    )
    enrol_candidates(contest, u, role="ta")
    return u


@pytest.fixture
def platform_admin_user() -> User:
    return User.objects.create_superuser(
        username="lifecycle_platform_admin",
        email="lifecycle_platform_admin@example.com",
        password="pass",
    )


@pytest.mark.django_db
def test_co_owner_can_toggle_status(
    api_client: APIClient, contest: Contest, co_owner_user: User
) -> None:
    """Classroom TAs publish and unpublish contests like the classroom owner."""
    api_client.force_authenticate(user=co_owner_user)
    response = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")
    assert response.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_co_owner_can_delete_contest(
    api_client: APIClient, contest: Contest, co_owner_user: User
) -> None:
    """Classroom TAs delete contests like the classroom owner."""
    api_client.force_authenticate(user=co_owner_user)
    response = api_client.delete(f"/api/v1/contests/{contest.id}/")
    assert response.status_code == status.HTTP_204_NO_CONTENT
    assert not Contest.objects.filter(id=contest.id).exists()


@pytest.mark.django_db
def test_owner_can_toggle_status(
    api_client: APIClient, contest: Contest, owner: User
) -> None:
    api_client.force_authenticate(user=owner)
    response = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")
    assert response.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_platform_admin_can_toggle_status(
    api_client: APIClient, contest: Contest, platform_admin_user: User
) -> None:
    api_client.force_authenticate(user=platform_admin_user)
    response = api_client.post(f"/api/v1/contests/{contest.id}/toggle_status/", {}, format="json")
    assert response.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_contest_detail_includes_bound_classroom_id_and_name(
    api_client: APIClient,
    contest: Contest,
    owner: User,
) -> None:
    api_client.force_authenticate(user=owner)
    classroom = contest.classroom_bindings.get().classroom
    classroom.icon = "database"
    classroom.save(update_fields=["icon"])

    bound_response = api_client.get(f"/api/v1/contests/{contest.id}/")
    assert bound_response.status_code == status.HTTP_200_OK
    assert bound_response.data["bound_classroom_id"] == str(classroom.uuid)
    assert bound_response.data["bound_classroom_name"] == classroom.name
    assert bound_response.data["bound_classroom_icon"] == "database"


@pytest.mark.django_db
def test_overview_metrics_uses_checkpoint_as_primary_online_count(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.IN_PROGRESS,
    )

    recent_checkpoint = (timezone.now() - timedelta(seconds=20)).isoformat()
    monkeypatch.setattr(
        contest_view_module,
        "get_last_checkpoint",
        lambda contest_id, user_id: recent_checkpoint if user_id == student.id else None,
    )
    monkeypatch.setattr(
        contest_view_module,
        "get_active_session",
        lambda contest_id, user_id: {"device_id": "device-a"} if user_id == student.id else None,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.get(f"/api/v1/contests/{contest.id}/overview-metrics/")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["online_now"] == 1
    assert response.data["online_active_sessions"] == 1
    assert response.data["exam"]["status"] == "running"
    assert response.data["exam"]["contest_type"] == contest.contest_type


@pytest.mark.django_db
def test_overview_metrics_allows_active_session_without_recent_checkpoint(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    student: User,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.PAUSED,
    )

    stale_checkpoint = (timezone.now() - timedelta(minutes=5)).isoformat()
    monkeypatch.setattr(
        contest_view_module,
        "get_last_checkpoint",
        lambda contest_id, user_id: stale_checkpoint if user_id == student.id else None,
    )
    monkeypatch.setattr(
        contest_view_module,
        "get_active_session",
        lambda contest_id, user_id: {"device_id": "device-b"} if user_id == student.id else None,
    )

    api_client.force_authenticate(user=owner)
    response = api_client.get(f"/api/v1/contests/{contest.id}/overview-metrics/")

    assert response.status_code == status.HTTP_200_OK
    assert response.data["online_now"] == 0
    assert response.data["online_active_sessions"] == 1


@pytest.mark.django_db
def test_overview_metrics_handles_exam_status_and_time_progress_boundaries(
    api_client: APIClient,
    owner: User,
    contest: Contest,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(contest_view_module, "get_last_checkpoint", lambda *args, **kwargs: None)
    monkeypatch.setattr(contest_view_module, "get_active_session", lambda *args, **kwargs: None)

    api_client.force_authenticate(user=owner)

    contest.start_time = timezone.now() + timedelta(minutes=10)
    contest.end_time = timezone.now() + timedelta(hours=1, minutes=10)
    contest.save(update_fields=["start_time", "end_time"])

    upcoming = api_client.get(f"/api/v1/contests/{contest.id}/overview-metrics/")
    assert upcoming.status_code == status.HTTP_200_OK
    assert upcoming.data["exam"]["status"] == "upcoming"
    assert upcoming.data["time_progress"]["progress_percent"] == 0
    assert upcoming.data["time_progress"]["is_started"] is False

    contest.start_time = timezone.now() - timedelta(minutes=5)
    contest.end_time = timezone.now() + timedelta(minutes=55)
    contest.save(update_fields=["start_time", "end_time"])

    running = api_client.get(f"/api/v1/contests/{contest.id}/overview-metrics/")
    assert running.status_code == status.HTTP_200_OK
    assert running.data["exam"]["status"] == "running"
    assert 0 < running.data["time_progress"]["progress_percent"] < 100
    assert running.data["time_progress"]["is_started"] is True
    assert running.data["time_progress"]["is_ended"] is False

    contest.start_time = timezone.now() - timedelta(hours=2)
    contest.end_time = timezone.now() - timedelta(minutes=1)
    contest.save(update_fields=["start_time", "end_time"])

    ended = api_client.get(f"/api/v1/contests/{contest.id}/overview-metrics/")
    assert ended.status_code == status.HTTP_200_OK
    assert ended.data["exam"]["status"] == "ended"
    assert ended.data["time_progress"]["progress_percent"] == 100
    assert ended.data["time_progress"]["remaining_seconds"] == 0
    assert ended.data["time_progress"]["is_ended"] is True


# ---------------------------------------------------------------------------
# ContestProblemViewSet: duplicate & reorder actions
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_contest_problem_duplicate_creates_clone(api_client, owner, contest):
    from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

    from apps.problems.models import LanguageConfig, Tag, TestCase

    asset = QuestionAsset.objects.create(
        owner=owner, asset_type=QuestionAsset.AssetType.CODING, title="Original",
        prompt="Question", payload={"description": "Question", "difficulty": "hard"},
    )
    problem = _create_problem(
        "Original", owner, question_asset=asset, time_limit=1200, memory_limit=256,
        required_keywords=["for"], forbidden_keywords=["eval"],
    )
    problem.slug = "a" * CodingProblem._meta.get_field("slug").max_length
    problem.save(update_fields=["slug"])
    tag = Tag.objects.create(name="Clone", slug="clone")
    problem.tags.add(tag)
    case = TestCase.objects.create(
        problem=problem, input_data="1", output_data="2", is_hidden=True, weight_percent=100,
    )
    config = LanguageConfig.objects.create(problem=problem, language="python", template_code="pass")
    ContestQuestionBinding.objects.create(
        contest=contest, question_asset=asset, coding_problem=problem,
        binding_type=QuestionAsset.AssetType.CODING, order=0, score=100,
    )

    api_client.force_authenticate(user=owner)
    url = f"/api/v1/contests/{contest.id}/problems/"
    copies = []
    for order in (1, 2):
        response = api_client.post(
            f"{url}duplicate/", {"problem_id": str(problem.id), "max_score": 70}, format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED
        binding = ContestQuestionBinding.objects.get(pk=response.data["binding_id"], contest=contest)
        clone = binding.coding_problem
        assert (binding.order, binding.score) == (order, 70)
        assert binding.question_asset_id == clone.question_asset_id
        assert clone.question_asset.title == "Original"
        assert clone.question_asset.payload["difficulty"] == "hard"
        assert (clone.time_limit, clone.memory_limit) == (1200, 256)
        assert clone.required_keywords == ["for"]
        assert clone.forbidden_keywords == ["eval"]
        assert clone.tags.get() == tag
        assert clone.test_cases.get(is_hidden=True, output_data="2").pk != case.pk
        assert clone.language_configs.get(template_code="pass").pk != config.pk
        copies.append(binding)

    assert len({asset.pk, *(b.question_asset_id for b in copies)}) == 3
    assert len({problem.slug, *(b.coding_problem.slug for b in copies)}) == 3
    response = api_client.patch(
        f"{url}{copies[0].pk}/", {"title": "Edited", "description": "Changed"}, format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert QuestionAsset.objects.get(pk=copies[0].question_asset_id).title == "Edited"
    for original in (asset, copies[1].question_asset):
        original.refresh_from_db()
        assert original.title == "Original"
        assert original.payload["description"] == "Question"


@pytest.mark.django_db
def test_contest_problem_reorder_via_problems_endpoint(api_client, owner, contest):
    from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

    bindings = []
    for i, title in enumerate(["A", "B", "C"]):
        p = _create_problem(f"Reorder {title}", owner)
        asset = QuestionAsset.objects.create(
            owner=owner, asset_type=QuestionAsset.AssetType.CODING, title=title,
        )
        p.question_asset = asset
        p.save(update_fields=["question_asset"])
        b = ContestQuestionBinding.objects.create(
            contest=contest, question_asset=asset, coding_problem=p,
            binding_type=QuestionAsset.AssetType.CODING, order=i, score=100,
        )
        bindings.append(b)

    api_client.force_authenticate(user=owner)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/problems/reorder/",
        {"orders": [
            {"id": str(bindings[2].id), "order": 0},
            {"id": str(bindings[0].id), "order": 1},
            {"id": str(bindings[1].id), "order": 2},
        ]},
        format="json",
    )

    assert response.status_code == 200
    bindings[2].refresh_from_db()
    bindings[0].refresh_from_db()
    bindings[1].refresh_from_db()
    assert bindings[2].order == 0
    assert bindings[0].order == 1
    assert bindings[1].order == 2


@pytest.mark.django_db
@pytest.mark.parametrize("closed_by", ["draft", "before_start", "global", "personal"])
def test_reopen_checks_window_and_preserves_submission(api_client, owner, contest, student, closed_by):
    enrol_candidates(contest, student)
    now = timezone.now()
    participant = ContestParticipant.objects.create(
        contest=contest, user=student, exam_status=ExamStatus.SUBMITTED,
        started_at=now - timedelta(minutes=30), left_at=now - timedelta(minutes=10),
        submit_reason="manual",
    )
    api_client.force_authenticate(user=owner)
    root = f"/api/v1/contests/{contest.pk}/"
    dashboard = root + f"participants/{student.pk}/dashboard/"
    assert api_client.get(dashboard).data["actions"]["can_reopen_exam"]
    if closed_by == "draft":
        contest.status = "draft"
    elif closed_by == "before_start":
        contest.start_time = now + timedelta(minutes=1)
    elif closed_by == "global":
        contest.end_time = now
    else:
        contest.individual_duration_minutes = 30
    contest.save()
    assert not api_client.get(dashboard).data["actions"]["can_reopen_exam"]
    data = {"user_id": student.pk}
    for route in ("reopen_exam/", "unlock_participant/"):
        assert api_client.post(root + route, data, format="json").status_code == 400
    response = api_client.patch(root + "update_participant/", {**data, "exam_status": "paused"}, format="json")
    assert response.status_code == 400
    current = contest.registrations.get()
    assert current.exam_status == ExamStatus.SUBMITTED
    assert current.left_at == participant.left_at
    assert current.submit_reason == "manual"
    assert current.integrity_attempt_id == participant.integrity_attempt_id


@pytest.mark.django_db
def test_problem_create_and_update_apply_max_score(api_client: APIClient, owner: User, contest: Contest) -> None:
    api_client.force_authenticate(user=owner)
    base = f"/api/v1/contests/{contest.id}/problems/"

    created = api_client.post(base, {"title": "Weighted", "max_score": 40}, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.data
    assert created.data["max_score"] == 40
    binding = ContestQuestionBinding.objects.get(pk=created.data["binding_id"])
    assert binding.score == 40

    updated = api_client.patch(f"{base}{binding.id}/", {"title": "Renamed", "max_score": 25}, format="json")
    assert updated.status_code == status.HTTP_200_OK, updated.data
    binding.refresh_from_db()
    assert binding.score == 25

    api_client.patch(f"{base}{binding.id}/", {"title": "Renamed again"}, format="json")
    invalid = api_client.patch(f"{base}{binding.id}/", {"title": "Never saved", "max_score": 0}, format="json")
    assert invalid.status_code == status.HTTP_400_BAD_REQUEST
    binding.refresh_from_db()
    assert binding.score == 25
    assert binding.question_asset.title == "Renamed again"


@pytest.mark.django_db
def test_contest_list_identifies_type_and_classroom(api_client: APIClient, owner: User) -> None:
    contest = create_contest_in_classroom(
        name="Listed", owner=owner, contest_type="paper_exam", description="Chapter 3", status="draft",
    )
    api_client.force_authenticate(user=owner)

    row = next(
        row for row in api_client.get("/api/v1/contests/?scope=manage").data["results"]
        if row["id"] == str(contest.id)
    )

    assert row["contest_type"] == "paper_exam"
    assert row["description"] == "Chapter 3"
    assert row["bound_classroom_id"] == str(contest.classroom_bindings.get().classroom.uuid)
