"""
Comprehensive tests for the ExamQuestion CRUD API.

Covers:
  - All 5 question types (true_false, single_choice, multiple_choice, short_answer, essay)
  - Field-level validation on serializer (options, correct_answer, score, prompt)
  - Permission checks (teacher/admin vs student vs unauthenticated)
  - CRUD lifecycle (create, list, retrieve, update, partial update, delete)
  - Reorder action
  - Auto-order assignment when order is omitted
  - Cross-contest isolation
  - Activity logging side effects
"""
from datetime import timedelta

import pytest
from django.db import connection
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.contests.models import ContestParticipant, ExamQuestion, ExamStatus
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset, QuestionBank
from apps.question_bank.question_assets import create_question_asset, ensure_question_bank_membership
from apps.contests import views as contest_views
from apps.contests.views import exam_question as exam_question_view_module
from apps.contests.services.question_edit_lock import lock_contest_for_question_edit
from apps.users.models import User
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def teacher():
    from apps.users.models import User
    return User.objects.create_user(
        username="eq_teacher", email="eq_teacher@test.com",
        password="pass123", role="teacher",
    )


@pytest.fixture
def student():
    from apps.users.models import User
    return User.objects.create_user(
        username="eq_student", email="eq_student@test.com",
        password="pass123", role="student",
    )


@pytest.fixture
def another_teacher():
    from apps.users.models import User
    return User.objects.create_user(
        username="eq_teacher2", email="eq_teacher2@test.com",
        password="pass123", role="teacher",
    )


@pytest.fixture
def contest(teacher):
    now = timezone.now()
    return create_contest_in_classroom(
        name="EQ Test Contest",
        owner=teacher,
        contest_type="paper_exam",
        status="published",
        start_time=now - timedelta(hours=1),
        end_time=now + timedelta(hours=2),
    )


@pytest.fixture
def other_contest(another_teacher):
    now = timezone.now()
    return create_contest_in_classroom(
        name="Other Contest",
        owner=another_teacher,
        status="published",
        start_time=now - timedelta(hours=1),
        end_time=now + timedelta(hours=2),
    )


def url(contest_id, question_id=None):
    base = f"/api/v1/contests/{contest_id}/exam-questions/"
    if question_id:
        return f"{base}{question_id}/"
    return base


@pytest.mark.django_db
def test_review_of_stale_revision_keeps_the_newer_question(api_client, teacher, contest):
    api_client.force_authenticate(user=teacher)
    question = ExamQuestion.objects.create(
        contest=contest, question_type="short_answer", prompt="Original", score=5, order=1,
    )
    path = url(contest.pk, question.pk)
    revision = api_client.get(path).data["updated_at"]
    accepted = api_client.patch(path, {"prompt": "New", "score": 8, "expected_revision": revision}, format="json")
    assert accepted.status_code == 200
    assert accepted.data["effective_max_score"] == 8
    stale = api_client.patch(path, {"prompt": "Old", "expected_revision": revision}, format="json")
    assert stale.status_code == 409
    assert stale.data["code"] == "QUESTION_CHANGED"
    question.refresh_from_db()
    assert question.prompt == "New"


def _create_exam_bank_item(
    *,
    bank: QuestionBank,
    owner,
    prompt: str,
    question_type: str = "single_choice",
    options: list[str] | None = None,
    correct_answer=1,
    score: int = 4,
):
    asset_type = {
        "single_choice": QuestionAsset.AssetType.SINGLE_CHOICE,
        "multiple_choice": QuestionAsset.AssetType.MULTIPLE_CHOICE,
        "true_false": QuestionAsset.AssetType.TRUE_FALSE,
        "short_answer": QuestionAsset.AssetType.SHORT_ANSWER,
        "essay": QuestionAsset.AssetType.ESSAY,
    }.get(question_type, QuestionAsset.AssetType.ESSAY)
    asset = create_question_asset(
        owner=owner,
        asset_type=asset_type,
        title=prompt,
        prompt=prompt,
        payload={
            "question_type": question_type,
            "options": options if options is not None else ["3", "4"],
            "correct_answer": correct_answer,
            "score": score,
            "order": 0,
        },
    )
    membership = ensure_question_bank_membership(
        bank=bank,
        question_asset=asset,
        order=0,
        actor=owner,
    )
    return asset, membership


# ═══════════════════════════════════════════════════════════════════
# CRUD Basics
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestCRUDLifecycle:
    def test_create_and_retrieve(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "What is 1+1?",
            "options": ["1", "2", "3"],
            "correct_answer": 1,
            "explanation": "Because 1 + 1 = 2.",
            "score": 3,
            "order": 0,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        qid = res.data["id"]
        assert res.data["prompt"] == "What is 1+1?"
        assert res.data["explanation"] == "Because 1 + 1 = 2."
        assert res.data["score"] == 3

        detail = api_client.get(url(contest.id, qid))
        assert detail.status_code == status.HTTP_200_OK
        assert detail.data["id"] == qid
        assert detail.data["explanation"] == "Because 1 + 1 = 2."

    def test_list_returns_ordered(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        ExamQuestion.objects.create(contest=contest, question_type="essay", prompt="Q2", score=5, order=1)
        ExamQuestion.objects.create(contest=contest, question_type="essay", prompt="Q1", score=3, order=0)

        res = api_client.get(url(contest.id))
        assert res.status_code == status.HTTP_200_OK
        assert len(res.data) == 2
        assert res.data[0]["prompt"] == "Q1"
        assert res.data[1]["prompt"] == "Q2"

    def test_full_update_put(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        q = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Old", score=3, order=0,
        )
        res = api_client.put(url(contest.id, q.id), {
            "question_type": "essay",
            "prompt": "New prompt",
            "score": 10,
            "order": 0,
        }, format="json")
        assert res.status_code == status.HTTP_200_OK
        assert res.data["prompt"] == "New prompt"
        assert res.data["score"] == 10

    def test_partial_update_patch(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        q = ExamQuestion.objects.create(
            contest=contest, question_type="single_choice",
            prompt="Q", options=["A", "B"], correct_answer=0, score=2, order=0,
        )
        res = api_client.patch(url(contest.id, q.id), {"score": 5}, format="json")
        assert res.status_code == status.HTTP_200_OK
        assert res.data["score"] == 5
        assert res.data["prompt"] == "Q"  # unchanged

    def test_delete(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        q = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Delete me", score=1, order=0,
        )
        res = api_client.delete(url(contest.id, q.id))
        assert res.status_code == status.HTTP_204_NO_CONTENT
        assert not ExamQuestion.objects.filter(id=q.id).exists()


# ═══════════════════════════════════════════════════════════════════
# All 5 Question Types
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestQuestionTypes:
    def test_true_false(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "true_false",
            "prompt": "The sky is blue.",
            "correct_answer": 0,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["question_type"] == "true_false"

    def test_true_false_with_int(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "true_false",
            "prompt": "Water is dry.",
            "correct_answer": 0,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED

    def test_true_false_invalid_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "true_false",
            "prompt": "Test",
            "correct_answer": "maybe",
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_single_choice(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "Pick one",
            "options": ["A", "B", "C"],
            "correct_answer": 2,
            "score": 3,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED

    def test_single_choice_rejects_array_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "Pick one",
            "options": ["A", "B"],
            "correct_answer": [0, 1],
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_multiple_choice(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "multiple_choice",
            "prompt": "Select all that apply",
            "options": ["A", "B", "C", "D"],
            "correct_answer": [0, 2],
            "score": 4,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED

    def test_multiple_choice_rejects_empty_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "multiple_choice",
            "prompt": "Select all",
            "options": ["A", "B"],
            "correct_answer": [],
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_short_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "short_answer",
            "prompt": "What is the capital of France?",
            "correct_answer": "Paris",
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED

    def test_essay(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Explain deadlock.",
            "score": 10,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["correct_answer"] is None

    def test_essay_with_code_block(self, api_client, teacher, contest):
        """Essay questions can contain code blocks in the prompt."""
        api_client.force_authenticate(user=teacher)
        prompt = 'How many times does this print "hello"?\n```c\nmain() { fork(); printf("hello"); }\n```'
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": prompt,
            "correct_answer": "2",
            "score": 3,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert "```c" in res.data["prompt"]


# ═══════════════════════════════════════════════════════════════════
# Validation
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestValidation:
    def test_score_must_be_positive(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Test",
            "score": 0,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_choice_requires_at_least_2_options(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "Pick",
            "options": ["Only one"],
            "correct_answer": 0,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_choice_allows_unset_correct_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "Pick",
            "options": ["A", "B"],
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["correct_answer"] is None

        res = api_client.post(url(contest.id), {
            "question_type": "multiple_choice",
            "prompt": "Pick many",
            "options": ["A", "B"],
            "correct_answer": None,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["correct_answer"] is None

    def test_choice_rejects_empty_multiple_choice_list(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "multiple_choice",
            "prompt": "Pick many",
            "options": ["A", "B"],
            "correct_answer": [],
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_essay_rejects_options(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Explain",
            "options": ["Should not be here"],
            "score": 5,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_short_answer_rejects_options(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "short_answer",
            "prompt": "Answer",
            "options": ["No"],
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_options_must_be_non_empty_strings(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "single_choice",
            "prompt": "Pick",
            "options": ["A", ""],
            "correct_answer": 0,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_true_false_rejects_3_options(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "true_false",
            "prompt": "T/F",
            "options": ["True", "False", "Maybe"],
            "correct_answer": 0,
            "score": 1,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST

    def test_omitted_prompt_defaults_to_empty(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "score": 5,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["prompt"] == ""

    def test_answer_format_accepts_markdown_math_for_subjective_question(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Show the derivation.",
            "score": 5,
            "answer_format": "markdown_math",
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["answer_format"] == "markdown_math"

    def test_answer_format_rejects_unknown_values(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Show the derivation.",
            "score": 5,
            "answer_format": "canvas",
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST


# ═══════════════════════════════════════════════════════════════════
# Auto-Order
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestObjectiveAnswerFormat:
    """Objective answers must be the 0-based option indexes students submit."""

    @pytest.mark.parametrize(
        ("question_type", "options", "correct_answer"),
        [
            ("true_false", ["True", "False"], True),
            ("true_false", ["True", "False"], "true"),
            ("true_false", [], 2),
            ("single_choice", ["a", "b", "c", "d"], "1"),
            ("single_choice", ["a", "b", "c", "d"], "B"),
            ("single_choice", ["a", "b", "c", "d"], "b"),
            ("single_choice", ["a", "b", "c", "d"], 4),
            ("single_choice", ["a", "b", "c", "d"], -1),
            ("single_choice", ["a", "b", "c", "d"], True),
            ("multiple_choice", ["a", "b", "c", "d"], ["0", "2"]),
            ("multiple_choice", ["a", "b", "c", "d"], [0, 9]),
            ("multiple_choice", ["a", "b", "c", "d"], [0, 0]),
            ("multiple_choice", ["a", "b", "c", "d"], [True]),
            ("multiple_choice", ["a", "b"], [[0]]),
            ("multiple_choice", ["a", "b"], [{}]),
            ("multiple_choice", ["a", "b"], [0, {"index": 1}]),
        ],
    )
    def test_rejects_non_index_answers(
        self, api_client, teacher, contest, question_type, options, correct_answer,
    ):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": question_type,
            "prompt": "Pick",
            "options": options,
            "correct_answer": correct_answer,
            "score": 2,
        }, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST
        assert "correct_answer" in str(res.data)
        assert not ExamQuestion.objects.filter(contest=contest).exists()

    def test_patch_options_rejects_answer_left_out_of_range(self, api_client, teacher, contest):
        question = ExamQuestion.objects.create(
            contest=contest,
            question_type="single_choice",
            prompt="Pick",
            options=["a", "b", "c"],
            correct_answer=2,
            score=2,
            order=0,
        )
        api_client.force_authenticate(user=teacher)
        res = api_client.patch(url(contest.id, question.id), {"options": ["a", "b"]}, format="json")
        assert res.status_code == status.HTTP_400_BAD_REQUEST
        question.refresh_from_db()
        assert question.options == ["a", "b", "c"]

    def test_patch_unrelated_field_keeps_working_on_legacy_answer(self, api_client, teacher, contest):
        question = ExamQuestion.objects.create(
            contest=contest,
            question_type="single_choice",
            prompt="Pick",
            options=["a", "b"],
            correct_answer="b",
            score=2,
            order=0,
        )
        api_client.force_authenticate(user=teacher)
        res = api_client.patch(url(contest.id, question.id), {"score": 3}, format="json")
        assert res.status_code == status.HTTP_200_OK

    def test_import_from_bank_rejects_non_index_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(
            owner=teacher,
            name="Legacy Bank",
            category=QuestionBank.Category.EXAM,
        )
        _asset, membership = _create_exam_bank_item(
            bank=bank,
            owner=teacher,
            prompt="Sky is blue",
            question_type="true_false",
            options=["True", "False"],
            correct_answer=True,
        )
        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {"items": [{"question_bank_id": str(bank.uuid), "question_id": str(membership.id)}]},
            format="json",
        )
        assert res.status_code == status.HTTP_400_BAD_REQUEST
        assert not ExamQuestion.objects.filter(contest=contest).exists()

    @pytest.mark.parametrize("question_type", ["single_choice", "multiple_choice"])
    @pytest.mark.parametrize("options", [[], ["A"]])
    def test_import_unset_choice_answer_still_requires_two_options(self, api_client, teacher, contest, question_type, options):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(owner=teacher, name="Incomplete draft", category=QuestionBank.Category.EXAM)
        _asset, membership = _create_exam_bank_item(
            bank=bank, owner=teacher, prompt="Pick", question_type=question_type,
            options=options, correct_answer=None,
        )
        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {"items": [{"question_bank_id": str(bank.uuid), "question_id": str(membership.id)}]},
            format="json",
        )
        assert res.status_code == status.HTTP_400_BAD_REQUEST
        assert not ExamQuestion.objects.filter(contest=contest).exists()

    def test_import_from_bank_allows_unset_choice_answer(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(
            owner=teacher,
            name="Draft Bank",
            category=QuestionBank.Category.EXAM,
        )
        _asset, membership = _create_exam_bank_item(
            bank=bank,
            owner=teacher,
            prompt="Pick",
            question_type="single_choice",
            options=["A", "B"],
            correct_answer=None,
        )
        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {"items": [{"question_bank_id": str(bank.uuid), "question_id": str(membership.id)}]},
            format="json",
        )
        assert res.status_code == status.HTTP_201_CREATED
        assert ExamQuestion.objects.get(contest=contest).correct_answer is None


@pytest.mark.django_db
class TestAutoOrder:
    def test_first_question_gets_order_0(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "First",
            "score": 1,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["order"] == 0

    def test_subsequent_question_gets_next_order(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q0", score=1, order=0,
        )
        ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q1", score=1, order=1,
        )
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Q2",
            "score": 1,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["order"] == 2

    def test_explicit_order_is_respected(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "Explicit",
            "score": 1,
            "order": 99,
        }, format="json")
        assert res.status_code == status.HTTP_201_CREATED
        assert res.data["order"] == 99


# ═══════════════════════════════════════════════════════════════════
# Reorder
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestReorder:
    def test_reorder_swaps_positions(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        q0 = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="A", score=1, order=0,
        )
        q1 = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="B", score=1, order=1,
        )
        res = api_client.post(
            url(contest.id) + "reorder/",
            {"orders": [{"id": q0.id, "order": 1}, {"id": q1.id, "order": 0}]},
            format="json",
        )
        assert res.status_code == status.HTTP_200_OK
        ids = [item["id"] for item in res.data]
        assert ids == [str(q1.id), str(q0.id)]

    def test_reorder_normalizes_gaps(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        q0 = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="A", score=1, order=0,
        )
        q1 = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="B", score=1, order=1,
        )
        # Set order to 10 and 20, should normalize to 0 and 1
        res = api_client.post(
            url(contest.id) + "reorder/",
            {"orders": [{"id": q0.id, "order": 10}, {"id": q1.id, "order": 20}]},
            format="json",
        )
        assert res.status_code == status.HTTP_200_OK
        orders = [item["order"] for item in res.data]
        assert orders == [0, 1]

    def test_reorder_empty_orders_returns_400(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(
            url(contest.id) + "reorder/",
            {"orders": []},
            format="json",
        )
        assert res.status_code == status.HTTP_400_BAD_REQUEST


# ═══════════════════════════════════════════════════════════════════
# Permissions
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestPermissions:
    def test_unauthenticated_is_rejected(self, api_client, contest):
        res = api_client.get(url(contest.id))
        assert res.status_code in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)

    def test_student_cannot_list(self, api_client, student, contest):
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        res = api_client.get(url(contest.id))
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_student_can_list_after_exam_started(self, api_client, student, contest):
        ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q", explanation="Teacher notes", score=1, order=0,
        )
        enrol_candidates(contest, student)
        participant = ContestParticipant.objects.create(
            contest=contest, user=student, exam_status="in_progress"
        )
        participant.started_at = timezone.now()
        participant.save(update_fields=["started_at"])
        api_client.force_authenticate(user=student)
        res = api_client.get(url(contest.id))
        assert res.status_code == status.HTTP_200_OK
        assert len(res.data) == 1
        assert "correct_answer" not in res.data[0]
        assert "explanation" not in res.data[0]

    def test_student_cannot_list_before_contest_start(self, api_client, student, teacher):
        future_contest = create_contest_in_classroom(
            name="Future Exam",
            owner=teacher,
            status="published",
            start_time=timezone.now() + timedelta(hours=2),
            end_time=timezone.now() + timedelta(hours=4),
        )
        ExamQuestion.objects.create(
            contest=future_contest, question_type="essay", prompt="Secret", score=1, order=0,
        )
        enrol_candidates(future_contest, student)
        ContestParticipant.objects.create(
            contest=future_contest, user=student, exam_status="in_progress", started_at=timezone.now()
        )
        api_client.force_authenticate(user=student)
        res = api_client.get(url(future_contest.id))
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_student_cannot_create(self, api_client, student, contest):
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        res = api_client.post(url(contest.id), {
            "question_type": "essay", "prompt": "Nope", "score": 1,
        }, format="json")
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_student_cannot_delete(self, api_client, student, teacher, contest):
        q = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q", score=1, order=0,
        )
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        res = api_client.delete(url(contest.id, q.id))
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_student_cannot_reorder(self, api_client, student, contest):
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        res = api_client.post(url(contest.id) + "reorder/", {"orders": []}, format="json")
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_other_teacher_cannot_manage(self, api_client, another_teacher, contest):
        """A teacher who does not own the contest cannot manage its questions."""
        api_client.force_authenticate(user=another_teacher)
        res = api_client.get(url(contest.id))
        assert res.status_code == status.HTTP_403_FORBIDDEN


# ═══════════════════════════════════════════════════════════════════
# Cross-Contest Isolation
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestIsolation:
    def test_questions_are_scoped_to_contest(self, api_client, teacher, contest, another_teacher, other_contest):
        ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="In contest A", score=1, order=0,
        )
        ExamQuestion.objects.create(
            contest=other_contest, question_type="essay", prompt="In contest B", score=1, order=0,
        )

        api_client.force_authenticate(user=teacher)
        res = api_client.get(url(contest.id))
        assert res.status_code == status.HTTP_200_OK
        assert len(res.data) == 1
        assert res.data[0]["prompt"] == "In contest A"

    def test_cannot_access_question_from_wrong_contest(self, api_client, teacher, contest, another_teacher, other_contest):
        q = ExamQuestion.objects.create(
            contest=other_contest, question_type="essay", prompt="Other", score=1, order=0,
        )
        api_client.force_authenticate(user=teacher)
        res = api_client.get(url(contest.id, q.id))
        assert res.status_code == status.HTTP_404_NOT_FOUND

    def test_delete_question_from_wrong_contest(self, api_client, teacher, contest, another_teacher, other_contest):
        q = ExamQuestion.objects.create(
            contest=other_contest, question_type="essay", prompt="Other", score=1, order=0,
        )
        api_client.force_authenticate(user=teacher)
        res = api_client.delete(url(contest.id, q.id))
        assert res.status_code == status.HTTP_404_NOT_FOUND
        assert ExamQuestion.objects.filter(id=q.id).exists()


# ═══════════════════════════════════════════════════════════════════
# Import From Question Bank
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestImportFromQuestionBank:
    def test_owner_can_import_exam_questions_from_bank(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(
            owner=teacher,
            name="Teacher Exam Bank",
            category=QuestionBank.Category.EXAM,
        )
        _asset, membership = _create_exam_bank_item(
            bank=bank,
            owner=teacher,
            prompt="2+2 = ?",
            options=["3", "4"],
            correct_answer=1,
            score=4,
        )

        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {
                "items": [
                    {
                        "question_bank_id": str(bank.uuid),
                        "question_id": str(membership.id),
                    }
                ],
            },
            format="json",
        )
        assert res.status_code == status.HTTP_201_CREATED
        rows = ExamQuestion.objects.filter(contest=contest).order_by("order", "id")
        assert rows.count() == 1
        assert rows.first().prompt == "2+2 = ?"
        assert rows.first().question_type == "single_choice"
        assert rows.first().score == 4

    @pytest.mark.parametrize("document_answer", [False, True], ids=["choice", "document"])
    def test_question_bank_round_trip_preserves_content(
        self, api_client, teacher, contest, document_answer,
    ):
        source_contest = create_contest_in_classroom(
            name="Source exam", owner=teacher, contest_type="paper_exam",
        )
        document = {"version": 1, "nodes": [{"type": "paragraph", "children": [{"type": "text", "text": "Reference"}]}]}
        content = {
            "prompt": "Explain your answer" if document_answer else "Choose the answer",
            "question_type": "essay" if document_answer else "single_choice",
            "options": [] if document_answer else ["A", "B"],
            "correct_answer": None if document_answer else 1,
            "answer_format": "open_document" if document_answer else "plain_text",
            "reference_answer_document": document if document_answer else None,
            "explanation": "Why this answer is correct",
            "explanation_document": document if document_answer else None,
            "score": 7,
        }
        source = ExamQuestion.objects.create(contest=source_contest, order=0, **content)
        bank = QuestionBank.objects.create(
            owner=teacher, name="Round trip bank", category=QuestionBank.Category.EXAM,
        )
        api_client.force_authenticate(user=teacher)
        ingest = api_client.post(
            "/api/v1/question-banks/inbox/ingest/",
            {"target_bank_id": str(bank.uuid),
             "items": [{"source_type": "exam_question", "source_id": str(source.id)}]},
            format="json",
        )
        assert ingest.status_code == status.HTTP_200_OK
        membership = bank.asset_memberships.get()
        content.update(prompt="Edited in the bank", score=9)
        edit = api_client.patch(
            f"/api/v1/question-banks/{bank.uuid}/questions/{membership.id}/",
            {"prompt": content["prompt"], "score": content["score"]},
            format="json",
        )
        assert edit.status_code == status.HTTP_200_OK
        response = api_client.post(
            url(contest.id) + "import-from-bank/",
            {"items": [{"question_bank_id": str(bank.uuid), "question_id": str(membership.id)}]},
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED
        imported = ExamQuestion.objects.get(contest=contest)
        assert {field: getattr(imported, field) for field in content} == content
        assert imported.source_mode == "copy"

        # A later edit of the original must not change the imported exam's copy.
        source.prompt = "Edited original"
        source.explanation = "Edited explanation"
        source.save()
        imported.refresh_from_db()
        assert imported.prompt == content["prompt"]
        assert imported.explanation == content["explanation"]

    def test_owner_can_import_asset_only_exam_question_from_membership(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(
            owner=teacher,
            name="Teacher Asset Only Exam Bank",
            category=QuestionBank.Category.EXAM,
        )
        asset = create_question_asset(
            owner=teacher,
            asset_type=QuestionAsset.AssetType.SINGLE_CHOICE,
            title="2+2 = ?",
            prompt="2+2 = ?",
            payload={
                "question_type": "single_choice",
                "options": ["3", "4"],
                "correct_answer": 1,
                "score": 4,
                "order": 0,
            },
        )
        membership = ensure_question_bank_membership(
            bank=bank,
            question_asset=asset,
            order=0,
            actor=teacher,
        )

        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {
                "items": [
                    {
                        "question_bank_id": str(bank.uuid),
                        "question_id": str(membership.id),
                    }
                ],
            },
            format="json",
        )

        assert res.status_code == status.HTTP_201_CREATED
        rows = ExamQuestion.objects.filter(contest=contest).order_by("order", "id")
        assert rows.count() == 1
        imported = rows.first()
        assert imported.prompt == "2+2 = ?"
        assert imported.question_type == "single_choice"
        assert imported.score == 4
        assert imported.source_question_id == membership.id
        assert ContestQuestionBinding.objects.filter(
            contest=contest,
            question_asset=asset,
            exam_question=imported,
        ).exists()

    def test_import_from_bank_rejects_non_membership_question_id(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        bank = QuestionBank.objects.create(
            owner=teacher,
            name="Teacher Exam Bank Non Membership Reject",
            category=QuestionBank.Category.EXAM,
        )
        asset, _membership = _create_exam_bank_item(
            bank=bank,
            owner=teacher,
            prompt="non-membership fallback",
            score=1,
        )

        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {
                "items": [
                    {
                        "question_bank_id": str(bank.uuid),
                        "question_id": str(asset.id),
                    }
                ],
            },
            format="json",
        )
        assert res.status_code == status.HTTP_404_NOT_FOUND

    def test_student_cannot_import_from_bank(self, api_client, student, contest):
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {"items": []},
            format="json",
        )
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_import_from_bank_rejects_invalid_uuid_payload(self, api_client, teacher, contest):
        api_client.force_authenticate(user=teacher)
        res = api_client.post(
            url(contest.id) + "import-from-bank/",
            {
                "items": [
                    {
                        "question_bank_id": "not-a-uuid",
                        "question_id": "not-a-uuid",
                    }
                ],
            },
            format="json",
        )
        assert res.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
class TestQuestionEditLockGuard:
    def test_create_checks_lock_while_contest_row_transaction_is_open(
        self,
        api_client,
        teacher,
        contest,
        monkeypatch,
    ):
        def assert_atomic_guard(**kwargs):
            assert connection.in_atomic_block is True
            return lock_contest_for_question_edit(**kwargs)

        monkeypatch.setattr(
            exam_question_view_module,
            "lock_contest_for_question_edit",
            assert_atomic_guard,
        )
        api_client.force_authenticate(user=teacher)

        response = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "transaction protected",
            "score": 1,
        }, format="json")

        assert response.status_code == status.HTTP_201_CREATED

    def test_started_participant_still_allows_structure_changes(self, api_client, teacher, contest):
        student = User.objects.create_user(
            username="answered-question-student",
            email="answered-question-student@example.com",
            password="pass123",
            role="student",
        )
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(
            contest=contest,
            user=student,
            exam_status=ExamStatus.IN_PROGRESS,
            started_at=timezone.now(),
        )
        api_client.force_authenticate(user=teacher)

        create_res = api_client.post(url(contest.id), {
            "question_type": "essay",
            "prompt": "added after the start",
            "score": 1,
        }, format="json")
        assert create_res.status_code == status.HTTP_201_CREATED

        q = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q", score=1, order=0,
        )
        update_res = api_client.patch(url(contest.id, q.id), {"order": 2}, format="json")
        assert update_res.status_code == status.HTTP_200_OK
        q.refresh_from_db()
        assert q.order == 2

        reorder_res = api_client.post(
            url(contest.id) + "reorder/",
            {"orders": [{"id": q.id, "order": 0}]},
            format="json",
        )
        assert reorder_res.status_code == status.HTTP_200_OK

        delete_res = api_client.delete(url(contest.id, q.id))
        assert delete_res.status_code == status.HTTP_204_NO_CONTENT
        assert not ExamQuestion.objects.filter(pk=q.pk).exists()

    def test_started_participant_still_blocks_a_type_change(self, api_client, teacher, contest):
        student = User.objects.create_user(
            username="type-change-student",
            email="type-change-student@example.com",
            password="pass123",
            role="student",
        )
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(
            contest=contest,
            user=student,
            exam_status=ExamStatus.IN_PROGRESS,
            started_at=timezone.now(),
        )
        q = ExamQuestion.objects.create(
            contest=contest, question_type="essay", prompt="Q", score=1, order=0,
        )
        api_client.force_authenticate(user=teacher)

        res = api_client.patch(url(contest.id, q.id), {"question_type": "short_answer"}, format="json")

        assert res.status_code == status.HTTP_409_CONFLICT
        assert res.data["error"]["code"] == "CONTEST_QUESTION_EDIT_LOCKED"

# ═══════════════════════════════════════════════════════════════════
# Export Paper
# ═══════════════════════════════════════════════════════════════════

@pytest.mark.django_db
class TestExportPaper:
    def test_owner_can_export_question_paper(self, api_client, teacher, contest, monkeypatch):
        api_client.force_authenticate(user=teacher)

        def _fake_builder(**kwargs):
            assert kwargs["contest"].id == contest.id
            assert kwargs["mode"] == "question"
            return HttpResponse(b"%PDF-1.4", content_type="application/pdf")

        monkeypatch.setattr(exam_question_view_module, "build_paper_exam_sheet_response", _fake_builder)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=question")
        assert res.status_code == status.HTTP_200_OK
        assert "application/pdf" in res["Content-Type"]

    def test_owner_can_export_answer_sheet(self, api_client, teacher, contest, monkeypatch):
        api_client.force_authenticate(user=teacher)

        def _fake_builder(**kwargs):
            assert kwargs["mode"] == "answer"
            assert kwargs["language"] == "en"
            return HttpResponse(b"%PDF-1.4", content_type="application/pdf")

        monkeypatch.setattr(exam_question_view_module, "build_paper_exam_sheet_response", _fake_builder)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=answer&language=en")
        assert res.status_code == status.HTTP_200_OK

    def test_student_cannot_export_paper(self, api_client, student, contest):
        enrol_candidates(contest, student)
        ContestParticipant.objects.create(contest=contest, user=student)
        api_client.force_authenticate(user=student)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=question")
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_other_teacher_cannot_export_paper(self, api_client, another_teacher, contest):
        api_client.force_authenticate(user=another_teacher)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=question")
        assert res.status_code == status.HTTP_403_FORBIDDEN

    def test_export_paper_returns_400_on_validation_error(self, api_client, teacher, contest, monkeypatch):
        api_client.force_authenticate(user=teacher)

        def _raise_validation(**kwargs):
            from apps.contests.services.export_service import ExportValidationError
            raise ExportValidationError("invalid mode")

        monkeypatch.setattr(exam_question_view_module, "build_paper_exam_sheet_response", _raise_validation)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=unknown")
        assert res.status_code == status.HTTP_400_BAD_REQUEST
        assert res.data["success"] is False

    def test_export_paper_returns_500_when_generation_fails_unexpectedly(
        self, api_client, teacher, contest, monkeypatch,
    ):
        # The catch-all must surface its own message. It used to raise an
        # un-imported APIException, so the handler itself died with NameError.
        api_client.force_authenticate(user=teacher)

        def _explode(**kwargs):
            raise RuntimeError("renderer crashed")

        monkeypatch.setattr(exam_question_view_module, "build_paper_exam_sheet_response", _explode)
        contest.contest_type = "paper_exam"
        contest.save(update_fields=["contest_type"])

        res = api_client.get(url(contest.id) + "export-paper/?mode=question")

        assert res.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
        assert "Failed to generate paper exam sheet" in str(res.data)
