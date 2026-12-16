from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from apps.contests.models import ContestParticipant, ExamAnswer, ExamQuestion
from apps.contests.tests.classroom_candidates import create_contest_in_classroom
from apps.problems.models import CodingProblem
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.submissions.models import Submission
from apps.users.models import User

pytestmark = pytest.mark.django_db


def client(user):
    api = APIClient()
    api.force_authenticate(user)
    return api


@pytest.fixture
def exam():
    teacher, student, peer = [
        User.objects.create_user(username=name, email=name + "@example.com")
        for name in ("teacher", "student", "peer")
    ]
    contest = create_contest_in_classroom(
        owner=teacher, students=[student, peer], status="published", contest_type="paper_exam",
    )
    attempt = ContestParticipant.objects.create(contest=contest, user=student, exam_status="submitted")
    ContestParticipant.objects.create(contest=contest, user=peer, exam_status="submitted")
    return contest, attempt, client(teacher), client(student), f"/api/v1/contests/{contest.pk}/"


def save(api, url, domains, revision=0):
    return api.put(url + "assessment-domains/", {"revision": revision, "domains": domains}, format="json")


def test_per_exam_validation_and_revision(exam):
    contest, _, staff, student, url = exam
    q = ExamQuestion.objects.create(contest=contest, score=10)
    key = str(q.pk)
    valid = [{"name": "Array", "questions": [key]}]
    assert save(student, url, valid).status_code == 403
    assert student.get(url + "assessment-domains/").status_code == 403
    assert student.get(url + "domain-results/").status_code == 403
    for invalid in (
        [{"name": str(i), "questions": []} for i in range(9)],
        valid + [{"name": " array ", "questions": []}],
        [{"name": "Loop", "questions": [str(uuid4())]}],
        [{"name": "Loop", "questions": [key, key]}],
    ):
        assert save(staff, url, invalid).status_code == 400
    assert save(staff, url, valid).data == {"domains": valid, "revision": 1}
    assert save(staff, url, []).status_code == 409
    q.delete()
    assert staff.get(url + "assessment-domains/").data["domains"][0]["questions"] == []


@pytest.mark.parametrize("saved_blank", [None, {"text": "  "}, {"selected": []}])
def test_overlap_blanks_pending_and_release(exam, saved_blank):
    contest, attempt, staff, student, url = exam

    def question(order, points, policy="normal"):
        return ExamQuestion.objects.create(contest=contest, order=order, score=points, score_policy=policy)

    a, blank, pending = question(0, 10), question(1, 30), question(2, 20)
    gift, excluded = question(3, 20, "full_marks"), question(4, 10, "excluded")
    ExamAnswer.objects.create(participant=attempt, question=a, score=6, answer={"text": "ok"})
    ExamAnswer.objects.create(participant=attempt, question=pending, answer={"text": "pending"})
    if saved_blank is not None:
        ExamAnswer.objects.create(participant=attempt, question=blank, answer=saved_blank)
    domains = [
        {"name": "A", "questions": [str(q.pk) for q in (a, blank, pending, gift, excluded)]},
        {"name": "B", "questions": [str(a.pk)]},
        {"name": "Empty", "questions": []},
    ]
    assert save(staff, url, domains).status_code == 200
    report = staff.get(url + "domain-results/").data
    assert report[0]["rates"][str(attempt.user_id)] == pytest.approx(0.15)
    assert report[0]["average"] == pytest.approx(0.075)
    assert report[1]["average"] == pytest.approx(0.3)
    assert report[2]["average"] is None
    mine = url + "my-domain-results/"
    assert student.get(mine).status_code == 403
    contest.results_published = True
    contest.save()
    assert student.get(mine).data == [
        {"name": "A", "rate": 0.15, "average": 0.075, "count": 3},
        {"name": "B", "rate": 0.6, "average": 0.3, "count": 1},
    ]
    contest.restrict_students = True
    contest.save()
    assert student.get(mine).status_code == 403


def test_unpublished_domains_only_in_authorized_staff_pdf(exam, monkeypatch):
    from io import BytesIO

    from apps.contests.exporters.renderers.base import BaseReportRenderer

    contest, attempt, staff, student, url = exam
    q = ExamQuestion.objects.create(contest=contest, score=10)
    ExamAnswer.objects.create(participant=attempt, question=q, score=8, answer={"text": "ok"})
    assert save(staff, url, [{"name": "Loops", "questions": [str(q.pk)]}]).status_code == 200

    def export(renderer):
        return BytesIO(str(renderer._domain_rows()).encode())

    monkeypatch.setattr(BaseReportRenderer, "export", export)
    staff_url = url + f"participants/{attempt.user_id}/report/"
    assert student.get(staff_url).status_code == 403
    assert student.get(url + "my_report/?staff_copy=true").content == b"[]"
    report = staff.get(staff_url)
    assert report.status_code == 200
    assert b"Loops" in report.content and b"80.0%" in report.content and b"40.0%" in report.content
    contest.restrict_students = True
    contest.save()
    assert staff.get(staff_url).content == report.content


def test_coding_binding_and_individual_release(exam):
    contest, attempt, staff, student, url = exam
    contest.contest_type = "coding"
    contest.individual_duration_minutes = 60
    contest.save()
    asset = QuestionAsset.objects.create(owner=contest.owner, asset_type="coding")
    problem = CodingProblem.objects.create(created_by=contest.owner, question_asset=asset, slug="domains")
    binding = ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, question_asset=asset, score=20, binding_type="coding",
    )
    domains = [{"name": "Loops", "questions": [str(binding.pk)]}]
    assert save(staff, url, domains).status_code == 200
    assert staff.get(url + "assessment-domains/").data["domains"] == domains
    submission = Submission.objects.create(
        contest=contest, user=attempt.user, problem=problem, status="judging", language="python", code="pass",
    )
    mine = url + "my-domain-results/"
    assert student.get(mine).status_code == 403
    submission.status, submission.score = "WA", 12
    submission.save()
    assert student.get(mine).data == [{"name": "Loops", "count": 1, "rate": 0.6, "average": None}]
    submission.status = "AC"
    submission.save()
    assert student.get(mine).data[0]["rate"] == 1
    report = staff.get(url + "domain-results/").data[0]
    assert report["questions"] == [str(problem.pk)]
    assert report["rates"][str(attempt.user_id)] == 1
    contest.individual_duration_minutes = None
    contest.scoreboard_visible_during_contest = True
    contest.save()
    assert staff.get(url + "domain-results/").data[0]["rates"][str(attempt.user_id)] == 1
