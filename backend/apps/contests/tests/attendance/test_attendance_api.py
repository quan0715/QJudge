from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import (
    Contest,
    ContestActivity,
    ContestParticipant,
    ExamAnswer,
    ExamEvent,
    ExamEvidenceFrame,
    ExamQuestion,
    ExamStatus,
)
from apps.contests.services.attendance import (
    build_attendance_status,
    build_participant_attendance_summary,
    create_attendance_credential,
)
from apps.problems.models import CodingProblem
from apps.submissions.models import Submission
from apps.users.models import User
from apps.contests.tests.classroom_candidates import enrol_candidates


def make_user(username: str, *, role: str = "student", is_staff: bool = False) -> User:
    return User.objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password="testpass123",
        role=role,
        is_staff=is_staff,
    )


def make_contest(owner: User | None = None, **overrides) -> Contest:
    now = timezone.now()
    defaults = {
        "name": "Attendance Exam",
        "owner": owner,
        "status": "published",
        "start_time": now - timedelta(minutes=5),
        "end_time": now + timedelta(hours=1),
        "attendance_check_enabled": True,
    }
    defaults.update(overrides)
    contest = Contest.objects.create(**defaults)
    enrol_candidates(contest)
    return contest


@pytest.mark.django_db
def test_teacher_can_get_qr_token() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_qr_teacher", role="teacher")
    contest = make_contest(owner=teacher)
    api_client.force_authenticate(user=teacher)

    response = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_in")

    assert response.status_code == 200
    assert response.data["purpose"] == "check_in"
    assert response.data["qr_value"].startswith("qj-att:v2:")
    assert len(response.data["manual_code"]) == 6
    assert response.data["manual_code"].isdigit()
    assert response.data["refresh_after_seconds"] == 300
    assert response.data["expires_in_seconds"] == 300


@pytest.mark.django_db
def test_qr_token_endpoint_reuses_active_credential() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_qr_reuse_teacher", role="teacher")
    contest = make_contest(owner=teacher)
    api_client.force_authenticate(user=teacher)

    first = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_in")
    other = make_user("other_invigilator", role="teacher")
    enrol_candidates(contest, other, role="ta")
    api_client.force_authenticate(user=other)
    second = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_out")

    assert first.status_code == 200
    assert second.status_code == 200
    assert second.data["token"] == first.data["token"]
    assert second.data["manual_code"] == first.data["manual_code"]
    assert second.data["qr_value"] == first.data["qr_value"]
    assert second.data["expires_at"] == first.data["expires_at"]


@pytest.mark.django_db
def test_student_cannot_get_qr_token() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_qr_owner", role="teacher")
    student = make_user("attendance_qr_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student)
    api_client.force_authenticate(user=student)

    response = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_in")

    assert response.status_code == 403


@pytest.mark.django_db
def test_student_self_scan_check_in_creates_event() -> None:
    api_client = APIClient()
    student = make_user("attendance_self_scan_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    token = create_attendance_credential(contest, "check_in")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {
            "mode": "student_self_scan",
            "purpose": "check_in",
            "token": token,
            "device_kind": "mobile",
        },
        format="json",
    )

    assert response.status_code == 201
    assert response.data["source_module"] == "attendance"
    event = ExamEvent.objects.get(id=response.data["event_id"])
    assert event.event_type == "attendance_check_in"
    assert event.metadata["attendance_mode"] == "student_self_scan"
    assert event.metadata["attendance_credential_source"] == "qr_token"
    assert event.metadata["evidence_cluster_id"] == response.data["evidence_cluster_id"]


@pytest.mark.django_db
def test_student_self_scan_manual_code_creates_event() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_manual_code_teacher", role="teacher")
    student = make_user("attendance_manual_code_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=teacher)
    token_response = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_in")
    manual_code = token_response.data["manual_code"].lower().replace("-", " ")

    api_client.force_authenticate(user=student)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {
            "mode": "student_self_scan",
            "purpose": "check_in",
            "manual_code": manual_code,
            "device_kind": "mobile",
        },
        format="json",
    )

    assert response.status_code == 201
    event = ExamEvent.objects.get(id=response.data["event_id"])
    assert event.event_type == "attendance_check_in"
    assert event.metadata["attendance_credential_source"] == "manual_code"


@pytest.mark.django_db
def test_student_self_scan_accepts_common_manual_code() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_wrong_manual_code_teacher", role="teacher")
    student = make_user("attendance_wrong_manual_code_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=teacher)
    token_response = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_out")

    api_client.force_authenticate(user=student)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {
            "mode": "student_self_scan",
            "purpose": "check_in",
            "manual_code": token_response.data["manual_code"],
        },
        format="json",
    )

    assert response.status_code == 201
    assert response.data["purpose"] == "check_in"


@pytest.mark.django_db
def test_validate_endpoint_accepts_valid_manual_code() -> None:
    api_client = APIClient()
    teacher = make_user("validate_code_teacher", role="teacher")
    student = make_user("validate_code_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=teacher)
    token_response = api_client.get(f"/api/v1/contests/{contest.id}/attendance/qr-token/?purpose=check_in")
    manual_code = token_response.data["manual_code"]

    api_client.force_authenticate(user=student)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/validate/",
        {"purpose": "check_in", "manual_code": manual_code},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["valid"] is True
    assert response.data["purpose"] == "check_in"
    assert response.data["credential_source"] == "manual_code"


@pytest.mark.django_db
def test_validate_endpoint_accepts_valid_token() -> None:
    api_client = APIClient()
    teacher = make_user("validate_token_teacher", role="teacher")
    student = make_user("validate_token_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    token = create_attendance_credential(contest, "check_in")["token"]

    api_client.force_authenticate(user=student)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/validate/",
        {"purpose": "check_in", "token": token},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["valid"] is True
    assert response.data["purpose"] == "check_in"
    assert response.data["credential_source"] == "qr_token"


@pytest.mark.django_db
def test_validate_endpoint_rejects_invalid_code() -> None:
    api_client = APIClient()
    teacher = make_user("validate_code_reject_teacher", role="teacher")
    student = make_user("validate_code_reject_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/validate/",
        {"purpose": "check_in", "manual_code": "000000"},
        format="json",
    )

    assert response.status_code == 400
    assert response.data["code"] == "invalid_attendance_manual_code"


@pytest.mark.django_db
def test_validate_endpoint_rejects_invalid_token() -> None:
    api_client = APIClient()
    student = make_user("validate_token_reject_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/validate/",
        {"purpose": "check_in", "token": "not-a-real-token"},
        format="json",
    )

    assert response.status_code == 400
    assert response.data["code"] == "invalid_attendance_token"


@pytest.mark.django_db
def test_validate_endpoint_requires_token_or_manual_code() -> None:
    api_client = APIClient()
    student = make_user("validate_missing_credential_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/validate/",
        {"purpose": "check_in"},
        format="json",
    )

    assert response.status_code == 400


@pytest.mark.django_db
@pytest.mark.parametrize("exam_status", [ExamStatus.IN_PROGRESS, ExamStatus.PAUSED, ExamStatus.LOCKED])
def test_student_self_scan_rejected_during_exam_runtime(exam_status: str) -> None:
    api_client = APIClient()
    student = make_user(f"attendance_runtime_{exam_status}")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=exam_status)
    token = create_attendance_credential(contest, "check_in")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {"mode": "student_self_scan", "purpose": "check_in", "token": token},
        format="json",
    )

    assert response.status_code == 409
    assert response.data["code"] == "check_in_only_before_personal_start"


@pytest.mark.django_db
def test_check_out_requires_submitted_status() -> None:
    api_client = APIClient()
    student = make_user("attendance_checkout_not_submitted")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.NOT_STARTED)
    token = create_attendance_credential(contest, "check_out")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {"mode": "student_self_scan", "purpose": "check_out", "token": token},
        format="json",
    )

    assert response.status_code == 409
    assert response.data["code"] == "checkout_not_available_until_submitted"


@pytest.mark.django_db
def test_completed_check_out_disables_student_check_out_action() -> None:
    student = make_user("attendance_checkout_done")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.SUBMITTED,
    )
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_out",
        metadata={
            "attendance_purpose": "check_out",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-checkout-done.webp",
        client_captured_at_ms=1,
    )

    status = build_attendance_status(contest, participant)

    assert status["checkOutStatus"] == "photo_confirmed"
    assert status["canCheckOut"] is False


@pytest.mark.django_db
def test_completed_check_in_disables_student_check_in_action_before_start() -> None:
    student = make_user("attendance_checkin_done")
    contest = make_contest()
    enrol_candidates(contest, student)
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
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-checkin-done.webp",
        client_captured_at_ms=1,
    )

    status = build_attendance_status(contest, participant)

    assert status["checkInStatus"] == "photo_confirmed"
    assert status["canCheckIn"] is False
    assert status["canStartExam"] is True


@pytest.mark.django_db
def test_incomplete_repeat_check_in_does_not_downgrade_ready_status() -> None:
    student = make_user("attendance_repeat_incomplete_ready")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.NOT_STARTED,
    )
    completed_event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=completed_event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-completed-before-repeat.webp",
        client_captured_at_ms=1,
    )
    ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )

    status = build_attendance_status(contest, participant)

    assert status["checkInStatus"] == "photo_confirmed"
    assert status["canStartExam"] is True


@pytest.mark.django_db
def test_student_self_scan_rejects_completed_check_in_before_start() -> None:
    api_client = APIClient()
    student = make_user("attendance_repeat_checkin_student")
    contest = make_contest()
    enrol_candidates(contest, student)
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
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-repeat-checkin.webp",
        client_captured_at_ms=1,
    )
    token = create_attendance_credential(contest, "check_in")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {"mode": "student_self_scan", "purpose": "check_in", "token": token},
        format="json",
    )

    participant.refresh_from_db()
    assert response.status_code == 409
    assert response.data["code"] == "attendance_check_in_already_completed"
    assert (
        ExamEvent.objects.filter(
            contest=contest,
            user=student,
            event_type="attendance_check_in",
        ).count()
        == 1
    )
    assert participant.exam_status == ExamStatus.NOT_STARTED


@pytest.mark.django_db
def test_student_self_scan_check_in_after_submission_still_rejected() -> None:
    api_client = APIClient()
    student = make_user("attendance_repeat_checkin_submitted_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.SUBMITTED,
    )
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-repeat-checkin-after-submit.webp",
        client_captured_at_ms=1,
    )
    token = create_attendance_credential(contest, "check_in")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {"mode": "student_self_scan", "purpose": "check_in", "token": token},
        format="json",
    )

    participant.refresh_from_db()
    assert response.status_code == 409
    assert response.data["code"] == "check_in_only_before_personal_start"
    assert participant.exam_status == ExamStatus.SUBMITTED


@pytest.mark.django_db
def test_student_self_scan_rejects_completed_check_out() -> None:
    api_client = APIClient()
    student = make_user("attendance_repeat_checkout_student")
    contest = make_contest()
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.SUBMITTED,
    )
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_out",
        metadata={
            "attendance_purpose": "check_out",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-repeat-checkout.webp",
        client_captured_at_ms=1,
    )
    token = create_attendance_credential(contest, "check_out")["token"]
    api_client.force_authenticate(user=student)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {"mode": "student_self_scan", "purpose": "check_out", "token": token},
        format="json",
    )

    participant.refresh_from_db()
    assert response.status_code == 409
    assert response.data["code"] == "attendance_check_out_already_completed"
    assert (
        ExamEvent.objects.filter(
            contest=contest,
            user=student,
            event_type="attendance_check_out",
        ).count()
        == 1
    )
    assert participant.exam_status == ExamStatus.SUBMITTED


@pytest.mark.django_db
def test_room_and_selfie_policy_requires_two_attendance_photos() -> None:
    student = make_user("attendance_two_photo_student")
    contest = make_contest(attendance_photo_policy="room_and_selfie")
    enrol_candidates(contest, student)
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
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        seq=1,
        object_key="attendance-room.webp",
        client_captured_at_ms=1,
    )

    status = build_attendance_status(contest, participant)
    summary = build_participant_attendance_summary(contest, participant)

    assert status["checkInStatus"] == "event_created"
    assert status["canStartExam"] is False
    assert "missing_photo" in summary["anomalies"]

    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        seq=2,
        object_key="attendance-selfie.webp",
        client_captured_at_ms=2,
    )

    status = build_attendance_status(contest, participant)
    summary = build_participant_attendance_summary(contest, participant)

    assert status["checkInStatus"] == "photo_confirmed"
    assert status["canStartExam"] is True
    assert "missing_photo" not in summary["anomalies"]


@pytest.mark.django_db
def test_teacher_can_reset_participant_exam_record() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_reset_teacher", role="teacher")
    student = make_user("attendance_reset_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(
        contest=contest,
        user=student,
        exam_status=ExamStatus.SUBMITTED,
        started_at=timezone.now() - timedelta(minutes=30),
        left_at=timezone.now() - timedelta(minutes=5),
        locked_at=timezone.now() - timedelta(minutes=20),
        lock_reason="focus lost",
        violation_count=4,
        submit_reason="manual submit",
    )
    question = ExamQuestion.objects.create(contest=contest, prompt="Q1")
    ExamAnswer.objects.create(
        participant=participant,
        question=question,
        answer={"selected": "A"},
        score=1,
    )
    problem = CodingProblem.objects.create(
        created_by=teacher,
        slug=f"reset-exam-record-problem-{contest.id}",
    )
    Submission.objects.create(
        contest=contest,
        user=student,
        problem=problem,
        language="python",
        code="print(1)",
        status="AC",
        score=100,
    )
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-reset.webp",
        client_captured_at_ms=1,
    )
    api_client.force_authenticate(user=teacher)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/participants/reset_exam_record/",
        {"user_id": student.id},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["deleted_answers"] == 1
    assert response.data["deleted_submissions"] == 1
    assert response.data["deleted_events"] == 1
    assert response.data["attendance_status"]["checkInStatus"] == "missing"
    assert ExamAnswer.objects.filter(participant=participant).count() == 0
    assert Submission.objects.filter(contest=contest, user=student).count() == 0
    assert ExamEvent.objects.filter(contest=contest, user=student).count() == 0
    assert ExamEvidenceFrame.objects.filter(contest=contest, user=student).count() == 0
    participant.refresh_from_db()
    assert participant.exam_status == ExamStatus.NOT_STARTED
    assert participant.started_at is None
    assert participant.left_at is None
    assert participant.locked_at is None
    assert participant.lock_reason == ""
    assert participant.violation_count == 0
    assert participant.submit_reason == ""
    assert ContestActivity.objects.filter(
        contest=contest,
        user=teacher,
        action_type="reset_exam_record",
    ).exists()


@pytest.mark.django_db
def test_teacher_assisted_check_in_uses_unified_event_endpoint() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_assist_teacher", role="teacher")
    student = make_user("attendance_assist_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student)
    api_client.force_authenticate(user=teacher)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {
            "mode": "teacher_assisted",
            "purpose": "check_in",
            "user_id": student.id,
            "reason": "student camera unavailable",
        },
        format="json",
    )

    assert response.status_code == 201
    event = ExamEvent.objects.get(id=response.data["event_id"])
    assert event.event_type == "attendance_check_in"
    assert event.metadata["attendance_mode"] == "teacher_assisted"
    assert event.metadata["assisted_by_user_id"] == teacher.id
    assert response.data["attendance_status"]["checkInStatus"] == "teacher_assisted"
    assert event.metadata["photo_required"] is False
    assert response.data["attendance_status"]["canStartExam"]
    assert api_client.get(f"/api/v1/contests/{contest.id}/participants/").data[0]["check_in_state"] == "confirmed"


@pytest.mark.django_db
def test_teacher_assisted_check_in_rejects_completed_check_in() -> None:
    api_client = APIClient()
    teacher = make_user("attendance_assist_repeat_teacher", role="teacher")
    student = make_user("attendance_assist_repeat_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student)
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "student_self_scan",
            "source_module": "attendance",
        },
    )
    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="attendance-assisted-repeat.webp",
        client_captured_at_ms=1,
    )
    api_client.force_authenticate(user=teacher)

    response = api_client.post(
        f"/api/v1/contests/{contest.id}/attendance/events/",
        {
            "mode": "teacher_assisted",
            "purpose": "check_in",
            "user_id": student.id,
            "reason": "student camera unavailable",
        },
        format="json",
    )

    assert response.status_code == 409
    assert response.data["code"] == "attendance_check_in_already_completed"
    assert (
        ExamEvent.objects.filter(
            contest=contest,
            user=student,
            event_type="attendance_check_in",
        ).count()
        == 1
    )


@pytest.mark.django_db
def test_teacher_assisted_check_in_requires_uploaded_evidence_to_be_ready() -> None:
    teacher = make_user("attendance_assist_ready_teacher", role="teacher")
    student = make_user("attendance_assist_ready_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(contest=contest, user=student)
    event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "teacher_assisted",
            "assisted_by_user_id": teacher.id,
            "source_module": "attendance",
            "photo_required": True,
            "required_photo_kinds": ["room"],
        },
    )

    assert build_attendance_status(contest, participant)["checkInStatus"] == "event_created"

    ExamEvidenceFrame.objects.create(
        contest=contest,
        user=student,
        exam_event=event,
        source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE,
        status=ExamEvidenceFrame.Status.UPLOADED,
        object_key="teacher-assisted.webp",
        client_captured_at_ms=1,
    )

    assert build_attendance_status(contest, participant)["checkInStatus"] == "teacher_assisted"


# ---------------------------------------------------------------------------
# Teacher-assisted evidence upload regression tests
# These cover the bug where evidence_upload_intents/confirm used user=request.user
# (the TA) to look up events/frames that actually belong to the student.
# ---------------------------------------------------------------------------

def _make_teacher_assisted_event(contest: Contest, teacher, student) -> ExamEvent:
    """Create a teacher-assisted attendance check-in event for student."""
    # Keep the fixture window and frame payload on the same clock.
    evidence_anchor_at_ms = int(timezone.now().timestamp() * 1000)
    return ExamEvent.objects.create(
        contest=contest,
        user=student,  # event belongs to student
        event_type="attendance_check_in",
        metadata={
            "attendance_purpose": "check_in",
            "attendance_mode": "teacher_assisted",
            "assisted_by_user_id": teacher.id,
            "assisted_by_username": teacher.username,
            "reason": "camera unavailable",
            "source_module": "attendance",
            "evidence_cluster_id": "attendance-test",
            "evidence_anchor_at_ms": evidence_anchor_at_ms,
            "evidence_window_start": evidence_anchor_at_ms - 1000,
            "evidence_window_end": evidence_anchor_at_ms + 1000,
            "photo_required": True,
            "required_photo_kinds": ["room"],
        },
    )


@pytest.mark.django_db
def test_ta_can_create_evidence_upload_intent_for_student() -> None:
    """TA can request upload URLs for a teacher-assisted attendance event."""
    api_client = APIClient()
    teacher = make_user("ta_intent_teacher", role="teacher")
    student = make_user("ta_intent_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student)
    event = _make_teacher_assisted_event(contest, teacher, student)
    frame_captured_at_ms = int(event.metadata["evidence_anchor_at_ms"])

    api_client.force_authenticate(user=teacher)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/exam/attendance/evidence/intents/",
        {
            "event_id": event.id,
            "evidence_cluster_id": "attendance-test",
            "source_module": "attendance",
            "evidence_mode": "audit",
            "frames": [{"client_captured_at_ms": frame_captured_at_ms, "seq": 1}],
        },
        format="json",
    )

    assert response.status_code == 201, response.data
    assert len(response.data["items"]) == 1
    frame = ExamEvidenceFrame.objects.get(id=response.data["items"][0]["evidence_frame_id"])
    assert frame.user_id == student.id  # frame must be owned by student, not TA


@pytest.mark.django_db
def test_non_manager_cannot_upload_intent_for_another_users_event() -> None:
    """A regular student cannot upload evidence for another student's event."""
    api_client = APIClient()
    owner = make_user("ta_perm_owner", role="teacher")
    student_a = make_user("ta_perm_student_a")
    student_b = make_user("ta_perm_student_b")
    contest = make_contest(owner=owner)
    enrol_candidates(contest, student_a)
    enrol_candidates(contest, student_a)
    ContestParticipant.objects.create(contest=contest, user=student_a)
    enrol_candidates(contest, student_b)
    enrol_candidates(contest, student_b)
    ContestParticipant.objects.create(contest=contest, user=student_b)
    event = _make_teacher_assisted_event(contest, owner, student_a)
    frame_captured_at_ms = int(event.metadata["evidence_anchor_at_ms"])

    # student_b tries to upload for student_a's event
    api_client.force_authenticate(user=student_b)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/exam/attendance/evidence/intents/",
        {
            "event_id": event.id,
            "source_module": "attendance",
            "evidence_mode": "audit",
            "frames": [{"client_captured_at_ms": frame_captured_at_ms, "seq": 1}],
        },
        format="json",
    )

    assert response.status_code == 403


@pytest.mark.django_db
def test_attendance_evidence_rejects_non_attendance_event() -> None:
    """Manager cannot use the TA bypass path for a non-attendance (anti-cheat) event."""
    api_client = APIClient()
    teacher = make_user("ta_bypass_teacher", role="teacher")
    student = make_user("ta_bypass_student")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student)
    enrol_candidates(contest, student)
    ContestParticipant.objects.create(contest=contest, user=student, exam_status=ExamStatus.IN_PROGRESS)
    # Create a non-attendance event (screen_share_stopped)
    other_event = ExamEvent.objects.create(
        contest=contest,
        user=student,
        event_type="screen_share_stopped",
        metadata={"attendance_mode": "teacher_assisted"},  # spoofed metadata
    )

    api_client.force_authenticate(user=teacher)
    response = api_client.post(
        f"/api/v1/contests/{contest.id}/exam/attendance/evidence/intents/",
        {
            "event_id": other_event.id,
            "source_module": "attendance",
            "evidence_mode": "audit",
            "frames": [
                {
                    "client_captured_at_ms": int(other_event.created_at.timestamp() * 1000),
                    "seq": 1,
                }
            ],
        },
        format="json",
    )

    # Should fail: event is not an attendance type, so TA bypass does not apply.
    # The normal path rejects because event.user != request.user.
    assert response.status_code == 400


@pytest.mark.django_db
def test_validated_scan_survives_rotation_and_is_bound_to_student_and_action():
    from django.core.cache import cache
    from apps.contests.services.attendance_credentials import _token_cache_key

    teacher = make_user("rotation_teacher", role="teacher")
    student, other = make_user("rotation_student"), make_user("rotation_other")
    contest = make_contest(owner=teacher)
    enrol_candidates(contest, student, other)
    root = f"/api/v1/contests/{contest.id}/attendance/"
    api = APIClient()
    api.force_authenticate(user=student)
    raw = create_attendance_credential(contest, "check_in")["token"]
    scan = api.post(root + "validate/", {"purpose": "check_in", "token": raw}, format="json")
    assert scan.status_code == 200
    cache.delete(_token_cache_key(raw))
    data = {"mode": "student_self_scan", "purpose": "check_in", "token": scan.data["scan_token"]}
    api.force_authenticate(user=other)
    assert api.post(root + "events/", data, format="json").status_code == 400
    api.force_authenticate(user=student)
    assert api.post(root + "events/", {**data, "purpose": "check_out"}, format="json").status_code == 400
    assert api.post(root + "events/", data, format="json").status_code == 201


@pytest.mark.django_db
def test_proctor_only_blocks_self_service_and_premature_departure():
    teacher = make_user("only_teacher", role="teacher")
    student = make_user("only_student")
    contest = make_contest(owner=teacher, attendance_proctor_only=True)
    enrol_candidates(contest, student)
    api = APIClient()
    root = f"/api/v1/contests/{contest.id}/attendance/"
    api.force_authenticate(user=student)
    raw = create_attendance_credential(contest, "check_in")["token"]
    assert api.post(root + "validate/", {"purpose": "check_in", "token": raw}, format="json").status_code == 400
    payload = {"mode": "teacher_assisted", "purpose": "check_in", "user_id": student.pk, "reason": "In person"}
    assert api.post(root + "events/", payload, format="json").status_code == 403
    api.force_authenticate(user=teacher)
    assert api.post(root + "events/", payload, format="json").status_code == 201
    assert api.post(root + "events/", payload, format="json").status_code == 409
    payload["purpose"] = "check_out"
    assert api.post(root + "events/", payload, format="json").status_code == 409
    contest.registrations.filter(user=student).update(exam_status=ExamStatus.SUBMITTED)
    assert api.post(root + "events/", payload, format="json").status_code == 201
    assert api.get(f"/api/v1/contests/{contest.id}/participants/").data[0]["check_out_state"] == "confirmed"


@pytest.mark.django_db
@pytest.mark.parametrize("automatic", [True, False])
def test_reentry_requires_new_checkout_but_keeps_checkin_and_history(automatic):
    teacher = make_user("reentry_teacher", role="teacher")
    student = make_user("reentry_student")
    contest = make_contest(owner=teacher, allow_multiple_joins=automatic, cheat_detection_enabled=False)
    enrol_candidates(contest, student)
    api = APIClient()
    root = f"/api/v1/contests/{contest.pk}/"
    events = root + "attendance/events/"
    assisted = {"mode": "teacher_assisted", "user_id": student.pk, "reason": "In person"}

    def roster():
        api.force_authenticate(teacher)
        return api.get(root + "participants/").data[0]

    api.force_authenticate(teacher)
    assert api.post(events, {**assisted, "purpose": "check_in"}, format="json").status_code == 201
    api.force_authenticate(student)
    assert api.post(root + "exam/start/").status_code == 200
    assert api.post(root + "exam/end/").status_code == 200
    token = create_attendance_credential(contest, "check_out")["token"]
    scan = api.post(root + "attendance/validate/", {"purpose": "check_out", "token": token}, format="json")
    old_grant = scan.data["scan_token"]
    api.force_authenticate(teacher)
    checkout = {**assisted, "purpose": "check_out"}
    assert api.post(events, checkout, format="json").status_code == 201
    assert roster()["check_out_state"] == "confirmed"
    if not automatic:
        assert api.post(root + "reopen_exam/", {"user_id": student.pk}, format="json").status_code == 200
        assert roster()["check_out_state"] == "missing"
    api.force_authenticate(student)
    assert api.post(root + "exam/start/").status_code == 200
    assert roster()["check_out_state"] == "missing"
    assert roster()["check_in_state"] == "confirmed"
    if automatic:
        api.force_authenticate(student)
        assert api.post(root + "exam/end/").status_code == 200
    else:
        result = api.patch(root + "update_participant/", {
            "user_id": student.pk, "exam_status": "submitted",
        }, format="json")
        assert result.status_code == 200
    assert roster()["check_out_state"] == "missing"
    summary = build_participant_attendance_summary(contest, contest.registrations.get())
    assert summary["status"]["canCheckOut"]
    assert len(summary["events"]) == 2
    api.force_authenticate(student)
    self_scan = {"mode": "student_self_scan", "purpose": "check_out", "token": old_grant}
    assert api.post(events, self_scan, format="json").status_code == 400
    if automatic:
        assert api.post(events, {**self_scan, "token": token}, format="json").status_code == 201
        assert roster()["check_out_state"] == "pending"
    api.force_authenticate(teacher)
    assert api.post(events, checkout, format="json").status_code == 201
    assert roster()["check_out_state"] == "confirmed"
    assert not build_attendance_status(contest, contest.registrations.get())["canCheckOut"]
