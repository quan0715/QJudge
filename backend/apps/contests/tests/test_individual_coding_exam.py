from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import ContestParticipant
from apps.contests.services.exam_schedule import reconcile_integrity_once
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates
from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
from apps.users.models import User


@pytest.fixture
def exam(db):
    now = timezone.now()
    owner = User.objects.create_user(username="teacher", role="teacher")
    return create_contest_in_classroom(
        name="Review", owner=owner, contest_type="coding", status="published",
        start_time=now - timedelta(minutes=20), end_time=now + timedelta(minutes=4),
        individual_duration_minutes=5, allow_multiple_joins=True,
    )


def student(exam, name):
    user = User.objects.create_user(username=name, email=f"{name}@example.org", role="student")
    enrol_candidates(exam, user)
    return user


def test_only_expired_student_is_collected_without_monitoring(exam):
    now = timezone.now()
    early, late = [ContestParticipant.objects.create(
        contest=exam, user=student(exam, name), started_at=now - timedelta(minutes=minutes),
        exam_status="in_progress",
    ) for name, minutes in (("early", 6), ("late", 2))]
    with pytest.raises(SubmissionAccessError):
        SubmissionAccessPolicy.enforce_contest_submission(early.user, exam)
    assert not SubmissionAccessPolicy.enforce_contest_submission(late.user, exam)
    assert reconcile_integrity_once(now)["submitted"] == 1
    assert reconcile_integrity_once(now)["submitted"] == 0
    early.refresh_from_db()
    late.refresh_from_db()
    assert early.exam_status == "submitted"
    assert early.left_at == early.started_at + timedelta(minutes=5)
    assert late.exam_status == "in_progress"


def test_start_and_reentry_keep_deadline_after_last_start(exam):
    client = APIClient()
    user = student(exam, "candidate")
    client.force_authenticate(user)
    path = f"/api/v1/contests/{exam.pk}/exam/start/"
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 400, response.data
    assert not exam.registrations.exists()
    exam.end_time += timedelta(minutes=2)
    exam.save()
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 200, response.data
    attempt = exam.registrations.get()
    assert response.data["deadline_at"] == attempt.started_at + timedelta(minutes=5)
    attempt.started_at -= timedelta(minutes=2)
    attempt.exam_status = "submitted"
    attempt.save()
    exam.end_time -= timedelta(minutes=2)
    exam.save()
    response = client.post(path, {}, format="json", HTTP_X_DEVICE_ID="one")
    assert response.status_code == 200, response.data
    assert response.data["deadline_at"] == attempt.started_at + timedelta(minutes=5)
    detail = client.get(f"/api/v1/contests/{exam.pk}/")
    assert detail.status_code == 200, detail.data
    assert detail.data["individual_duration_minutes"] == 5
    assert detail.data["deadline_at"] == response.data["deadline_at"]
    attempt.started_at -= timedelta(minutes=4)
    attempt.exam_status = "submitted"
    attempt.save()
    assert client.post(path, {}, format="json").status_code == 400


def test_create_and_validate_individual_schedule(exam):
    client = APIClient()
    client.force_authenticate(exam.owner)
    classroom = exam.classroom_bindings.get().classroom
    url = f"/api/v1/classrooms/{classroom.uuid}/contests/"
    data = {"name": "review", "contest_type": "coding", "individual_duration_minutes": 90}
    assert client.post(url, {**data, "contest_type": "paper_exam"}, format="json").status_code == 400
    assert client.post(url, {**data, "individual_duration_minutes": 0}, format="json").status_code == 400
    result = client.post(url, data, format="json")
    assert result.status_code == 201, result.data
    created = type(exam).objects.get(name="review")
    assert created.individual_duration_minutes == 90
    path = f"/api/v1/contests/{created.pk}/"
    now = timezone.now()
    window = {"start_time": now.isoformat(), "end_time": (now + timedelta(minutes=90)).isoformat()}
    assert client.patch(path, window, format="json").status_code == 400
    assert client.patch(path, {"individual_duration_minutes": None}, format="json").status_code == 400
    assert client.patch(f"/api/v1/contests/{exam.pk}/", {"individual_duration_minutes": 9}, format="json").status_code == 400
    result = client.patch(path, {**window, "individual_duration_minutes": 60, "status": "published"}, format="json")
    assert result.status_code == 200, result.data
    created.refresh_from_db()
    assert created.individual_duration_minutes == 60


def test_timeout_does_not_drain_shared_monitoring(exam):
    from apps.contests.services.exam_schedule import finalize_due_exam
    from apps.contests.services.integrity_sessions import ensure_resident_session

    exam.cheat_detection_enabled = True
    exam.save()
    run = ensure_resident_session(exam.pk)
    now = timezone.now()
    for name, minutes in (("early", 6), ("late", 2)):
        ContestParticipant.objects.create(
            contest=exam, user=student(exam, name), started_at=now - timedelta(minutes=minutes),
            exam_status="in_progress",
        )
    assert finalize_due_exam(exam.pk, now=now) == 1
    run.refresh_from_db()
    assert run.session_state in ("prepared", "active")
    assert finalize_due_exam(exam.pk, now=exam.end_time) == 1
    run.refresh_from_db()
    assert run.session_state == "draining"
