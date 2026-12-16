from __future__ import annotations

from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import Contest, ContestParticipant, ExamEvent, ExamEvidenceFrame, ExamStatus
from apps.users.models import User
from apps.contests.tests.classroom_candidates import enrol_candidates


def make_user(username: str, *, role: str = "student") -> User:
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password="testpass123",
        role=role,
    )


def make_contest(**overrides) -> Contest:
    now = timezone.now()
    defaults = {
        "name": "Attendance Start Gate",
        "status": "published",
        "start_time": now - timedelta(minutes=5),
        "end_time": now + timedelta(hours=1),
        "attendance_check_enabled": True,
    }
    defaults.update(overrides)
    return Contest.objects.create(**defaults)


@pytest.mark.django_db
def test_start_exam_requires_confirmed_attendance_check_in() -> None:
    api_client = APIClient()
    student = make_user("attendance_start_blocked")
    contest = make_contest()
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=student)

    response = api_client.post(f"/api/v1/contests/{contest.id}/exam/start/")

    assert response.status_code == 403
    assert response.data["code"] == "attendance_check_in_required"
    assert (
        response.data["error"]["message"]
        == "Please complete attendance check-in before starting the exam."
    )


@pytest.mark.django_db
def test_start_exam_allows_teacher_assisted_check_in() -> None:
    api_client = APIClient()
    student = make_user("attendance_start_allowed")
    teacher = make_user("attendance_start_teacher", role="teacher")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.NOT_STARTED,
    )
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "teacher_assisted",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="teacher-assisted-start.webp",
        client_captured_at_ms=1,
    )
    api_client.force_authenticate(user=student)

    response = api_client.post(f"/api/v1/contests/{contest.id}/exam/start/")

    assert response.status_code == 200
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.IN_PROGRESS


@pytest.mark.django_db
def test_attendance_evidence_confirm_allows_not_started_participant() -> None:
    api_client = APIClient()
    student = make_user("attendance_confirm_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
            "evidence_cluster_id": "attendance-test-event",
        },
    )
    frame = ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        evidence_cluster_id="attendance-test-event",
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        evidence_mode=ExamEvidenceFrame.EvidenceMode.AUDIT,
        upload_session_id="attendance-upload-1",
        seq=1,
        object_key=f"contest_{contest.id}/user_{student.id}/session_attendance-upload-1/attendance/ts_1_seq_0001.webp",
        client_captured_at_ms=1,
        status=ExamEvidenceFrame.Status.ISSUED,
    )
    api_client.force_authenticate(user=student)

    with patch("apps.contests.views.exam_evidence.get_s3_client") as mock_get_s3_client:
        mock_get_s3_client.return_value.head_object.return_value = {
            "ContentLength": 1234,
            "ContentType": "image/webp",
            "ETag": '"attendance-etag"',
        }
        response = api_client.post(
            f"/api/v1/contests/{contest.id}/exam/attendance/evidence/confirm/",
            {
                "event_id": event.id,
                "upload_session_id": "attendance-upload-1",
                "frames": [
                    {
                        "evidence_frame_id": frame.id,
                        "object_key": frame.object_key,
                        "byte_size": 1234,
                    }
                ],
            },
            format="json",
        )

    assert response.status_code == 200
    frame.refresh_from_db()
    assert frame.status == ExamEvidenceFrame.Status.UPLOADED


@pytest.mark.django_db
@pytest.mark.parametrize("submitted", [False, True])
def test_patrol_is_independent_of_attempt_and_revoke_targets_one_event(submitted):
    api = APIClient()
    teacher = make_user("patrol_teacher", role="teacher")
    student = make_user("patrol_student")
    contest = make_contest(owner=teacher, attendance_patrol=True, attendance_proctor_only=True)
    enrol_candidates(contest, student)
    url = f"/api/v1/contests/{contest.pk}/"
    api.force_authenticate(user=student)
    assert api.post(url + "exam/start/").status_code == 200
    attempt = ContestParticipant.objects.get(contest=contest, user=student)
    assert attempt.exam_status == ExamStatus.IN_PROGRESS
    started_at = attempt.started_at
    if submitted:
        attempt.exam_status = ExamStatus.SUBMITTED
        attempt.left_at = timezone.now()
        attempt.save(update_fields=["exam_status", "left_at"])
    before = (attempt.exam_status, started_at, attempt.left_at)
    data = {"mode": "teacher_assisted", "purpose": "check_in", "user_id": student.pk, "reason": "In person"}
    events = url + "attendance/events/"
    assert api.post(events, data).status_code == 403
    api.force_authenticate(user=teacher)
    first = api.post(events, data)
    assert first.status_code == 201
    status = first.data["attendance_status"]
    assert status["checkInStatus"] == "teacher_assisted"
    assert not status["attendanceRequired"] and not status["canCheckOut"]
    assert api.post(events, data).status_code == 409
    undo = url + "attendance/revoke-patrol/"
    payload = {"user_id": student.pk, "event_id": first.data["event_id"]}
    api.force_authenticate(user=student)
    assert api.post(undo, payload).status_code == 403
    api.force_authenticate(user=teacher)
    assert api.post(undo, payload).status_code == 200
    assert api.post(events, data).status_code == 201
    assert api.post(undo, payload).status_code == 409
    attempt.refresh_from_db()
    assert (attempt.exam_status, attempt.started_at, attempt.left_at) == before


@pytest.mark.django_db
def test_patrol_record_is_private_optional_and_removed_on_revoke():
    from base64 import b64decode
    from io import BytesIO

    from django.core.files.uploadedfile import SimpleUploadedFile
    from PIL import Image

    from apps.contests.models import PatrolRecord

    teacher = make_user("patrol_manager", role="teacher")
    student = make_user("patrol_subject")
    contest = make_contest(owner=teacher, attendance_patrol=True, attendance_proctor_only=True)
    enrol_candidates(contest, student)
    api = APIClient()
    api.force_authenticate(user=teacher)
    root = f"/api/v1/contests/{contest.pk}/attendance/"
    fields = {"mode": "teacher_assisted", "user_id": student.pk, "purpose": "check_in",
              "reason": "In person", "patrol_note": "  Private memo  "}
    bad = SimpleUploadedFile("bad.jpg", b"invalid", content_type="image/jpeg")
    assert api.post(root + "events/", {**fields, "patrol_photo": bad}, format="multipart").status_code == 400
    assert not ExamEvent.objects.filter(contest=contest, event_type="attendance_check_in").exists()
    raw = BytesIO()
    Image.new("RGB", (50, 30)).save(raw, format="JPEG")
    photo = SimpleUploadedFile("card.jpg", raw.getvalue() + b"extra-data", content_type="image/jpeg")
    response = api.post(root + "events/", {**fields, "patrol_photo": photo}, format="multipart")
    assert response.status_code == 201
    event = ExamEvent.objects.get(pk=response.data["event_id"])
    assert "Private memo" not in str(event.metadata) and "Private memo" not in str(response.data)
    params = {"user_id": student.pk, "event_id": event.pk}
    record = root + "patrol-record/"
    saved = api.get(record, params)
    assert saved.status_code == 200 and "no-store" in saved["Cache-Control"]
    assert saved.data["note"] == "Private memo"
    jpeg = b64decode(saved.data["photo"])
    assert jpeg.startswith(b"\xff\xd8") and b"extra-data" not in jpeg
    assert api.get(record, {**params, "user_id": teacher.pk}).status_code == 404
    api.force_authenticate(user=student)
    assert api.get(record, params).status_code == 403
    assert api.post(root + "events/", fields).status_code == 403
    api.force_authenticate(user=teacher)
    assert api.post(root + "revoke-patrol/", params).status_code == 200
    assert not PatrolRecord.objects.filter(event=event).exists()
    assert api.get(record, params).status_code == 404
    assert api.post(root + "events/", fields, format="json").status_code == 201
    assert not PatrolRecord.objects.get(event__contest=contest).photo
