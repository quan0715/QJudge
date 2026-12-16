"""GET /api/v1/submissions/ query filters.

The ``problem`` filter encodes that the ``problem`` filter targets ``CodingProblem.id`` — not
``ContestQuestionBinding.id``. We had a production 400 flood when the contest
solver page forwarded a binding UUID into this filter; without a test pinning
the contract, future refactors could re-introduce the same ambiguity.
"""
from __future__ import annotations

import uuid
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import ContestParticipant, ExamStatus
from apps.problems.models import CodingProblem
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.submissions.models import Submission
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates

User = get_user_model()


class SubmissionListProblemFilterContractTests(TestCase):
    """The ``problem`` query param MUST be a CodingProblem.id."""

    @classmethod
    def setUpTestData(cls) -> None:
        cls.teacher = User.objects.create_user(
            username="teacher",
            email="teacher@test.com",
            password="password123",
            role="teacher",
        )
        cls.student = User.objects.create_user(
            username="student",
            email="student@test.com",
            password="password123",
            role="student",
        )

        cls.contest = create_contest_in_classroom(
            name="Filter Contract Contest",
            owner=cls.teacher,
            status="published",
        )
        enrol_candidates(cls.contest, cls.student)
        ContestParticipant.objects.create(
            contest=cls.contest,
            user=cls.student,
            exam_status=ExamStatus.NOT_STARTED,
        )

        cls.coding_problem = CodingProblem.objects.create(
            time_limit=1000,
            memory_limit=256,
            created_by=cls.teacher,
        )

        asset = QuestionAsset.objects.create(
            owner=cls.teacher,
            asset_type=QuestionAsset.AssetType.CODING,
            title="Contract Problem",
        )

        cls.binding = ContestQuestionBinding.objects.create(
            contest=cls.contest,
            question_asset=asset,
            coding_problem=cls.coding_problem,
            binding_type=QuestionAsset.AssetType.CODING,
            score=100,
            created_by=cls.teacher,
        )

        cls.submission = Submission.objects.create(
            user=cls.student,
            problem=cls.coding_problem,
            language="python",
            code="print('hi')",
            status="AC",
            contest=cls.contest,
        )

    def setUp(self) -> None:
        self.client = APIClient()
        self.client.force_authenticate(user=self.teacher)

    def test_filter_accepts_coding_problem_id(self) -> None:
        response = self.client.get(
            "/api/v1/submissions/",
            {
                "contest": str(self.contest.id),
                "problem": str(self.coding_problem.id),
            },
        )
        assert response.status_code == 200, response.content
        ids = {str(row["id"]) for row in response.data["results"]}
        assert str(self.submission.id) in ids

    def test_filter_rejects_contest_question_binding_id(self) -> None:
        """Contract: binding.id is NOT a substitute for coding_problem.id.

        Regression test — we had a production 400 when the contest solver page
        sent binding.id here. If a future refactor relaxes the filter to swallow
        both IDs, this test forces an intentional decision.
        """
        response = self.client.get(
            "/api/v1/submissions/",
            {
                "contest": str(self.contest.id),
                "problem": str(self.binding.id),
            },
        )
        assert response.status_code == 400, response.content
        assert "problem" in (response.data.get("error") or {}).get("details", {})

    def test_filter_rejects_unknown_uuid(self) -> None:
        response = self.client.get(
            "/api/v1/submissions/",
            {
                "contest": str(self.contest.id),
                "problem": str(uuid.uuid4()),
            },
        )
        assert response.status_code == 400, response.content


class SubmissionListUserFilterTests(TestCase):
    """The ``user`` filter narrows a viewer's own scope; it never widens it."""

    @classmethod
    def setUpTestData(cls) -> None:
        owner = User.objects.create_user(username="problem-owner", email="problem@example.com", password="password123")
        cls.problem = CodingProblem.objects.create(slug="user-filter-problem", created_by=owner)
        cls.contest = create_contest_in_classroom(
            name="User Filter Contest", owner=owner, status="published",
            start_time=timezone.now() - timedelta(hours=1), end_time=timezone.now() + timedelta(hours=1),
            scoreboard_visible_during_contest=False,
        )
        cls.user1 = User.objects.create_user(username="user1", email="user1@example.com", password="password123")
        cls.user2 = User.objects.create_user(username="user2", email="user2@example.com", password="password123")
        for user in (cls.user1, cls.user2):
            enrol_candidates(cls.contest, user)
            ContestParticipant.objects.create(contest=cls.contest, user=user, exam_status=ExamStatus.IN_PROGRESS)
        cls.own = [cls._submission(cls.user1), cls._submission(cls.user1)]
        cls.others = cls._submission(cls.user2)

    @classmethod
    def _submission(cls, user):
        return Submission.objects.create(
            problem=cls.problem, user=user, contest=cls.contest, language="python", code="print('hello')",
            status="AC",
        )

    def setUp(self) -> None:
        self.client = APIClient()
        self.client.force_authenticate(user=self.user1)

    def _ids(self, query):
        response = self.client.get(f"/api/v1/submissions/?contest={self.contest.id}{query}")
        self.assertEqual(response.status_code, 200, response.data)
        data = response.json()
        return {row["id"] for row in data.get("results", data)}

    def test_filter_by_own_user_id(self) -> None:
        self.assertEqual(self._ids(f"&user={self.user1.id}"), {s.id for s in self.own})

    def test_filter_by_another_user_stays_within_own_scope(self) -> None:
        self.assertEqual(self._ids(f"&user={self.user2.id}"), set())

    def test_without_user_filter_only_own_submissions(self) -> None:
        self.assertEqual(self._ids(""), {s.id for s in self.own})

    def test_anonymous_standings_keep_named_coding_submissions_private(self) -> None:
        self.contest.scoreboard_visible_during_contest = True
        self.contest.save(update_fields=["scoreboard_visible_during_contest"])
        own = {s.id for s in self.own}
        self.assertEqual(self._ids("&include_all=true"), own)
        self.assertEqual(self._ids(f"&user={self.user2.id}"), set())
        self.contest.end_time = timezone.now() - timedelta(minutes=1)
        self.contest.save(update_fields=["end_time"])
        self.assertEqual(self._ids(""), own)
        self.client.force_authenticate(user=self.contest.owner)
        self.assertEqual(self._ids("&include_all=true"), own | {self.others.id})

    def test_filter_by_nonexistent_user_is_rejected(self) -> None:
        response = self.client.get(f"/api/v1/submissions/?contest={self.contest.id}&user=99999")
        self.assertEqual(response.status_code, 400)
