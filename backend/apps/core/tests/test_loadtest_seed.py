"""The load-test fixture must support real classroom-based first attempts and reruns."""
import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.classrooms.models import Classroom
from apps.contests.models import Contest, ContestParticipant, ExamStatus
from apps.core.management.commands import seed_loadtest_data as seed


@pytest.mark.django_db
def test_loadtest_students_can_start_both_contests_after_seeding_and_reseeding(monkeypatch):
    monkeypatch.setattr(seed, "NUM_STUDENTS", 2)
    outsider = get_user_model().objects.create_user(username="lt_unrelated")
    call_command("seed_loadtest_data")
    classroom = Classroom.objects.get(owner__username=seed.TEACHER_USERNAME)
    assert classroom.memberships.get(role="teacher").user.username == seed.TEACHER_USERNAME
    assert classroom.memberships.count() == 3
    students = [
        membership.user
        for membership in classroom.memberships.filter(role="student").select_related("user").order_by("user__username")
    ]
    assert [user.username for user in students] == ["lt_001", "lt_002"]

    paper = Contest.objects.get(name=seed.CONTEST_NAME)
    coding = Contest.objects.get(name=seed.CODING_CONTEST_NAME)
    assert paper.exam_questions.count() == 5
    assert coding.question_bindings.filter(coding_problem__isnull=False).count() == 3
    assert not ContestParticipant.objects.filter(contest__in=[paper, coding]).exists()

    client = APIClient()
    client.force_authenticate(students[0])
    for contest in (paper, coding):
        response = client.post(f"/api/v1/contests/{contest.pk}/exam/start/", HTTP_X_DEVICE_ID="lt-device")
        assert response.status_code == 200, response.data
    old_attempt = ContestParticipant.objects.get(contest=paper, user=students[0])
    assert old_attempt.exam_status == ExamStatus.IN_PROGRESS
    outsider_attempt = ContestParticipant.objects.create(contest=paper, user=outsider, exam_status=ExamStatus.SUBMITTED)

    call_command("seed_loadtest_data")
    assert classroom.memberships.get(role="teacher").user.username == seed.TEACHER_USERNAME
    assert classroom.memberships.count() == 3
    reset = ContestParticipant.objects.get(pk=old_attempt.pk)
    assert reset.exam_status == ExamStatus.NOT_STARTED
    assert reset.integrity_attempt_id != old_attempt.integrity_attempt_id
    assert not classroom.members.filter(pk=outsider.pk).exists()
    outsider_attempt.refresh_from_db()
    assert outsider_attempt.exam_status == ExamStatus.SUBMITTED
    assert classroom.classroom_contests.count() == 2
    assert coding.question_bindings.filter(coding_problem__isnull=False).count() == 3
    assert paper.exam_questions.count() == 5
    assert client.post(f"/api/v1/contests/{paper.pk}/exam/start/", HTTP_X_DEVICE_ID="lt-device").status_code == 200
