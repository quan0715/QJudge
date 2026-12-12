import pytest
from rest_framework.test import APIClient

from apps.contests.tests.classroom_candidates import create_contest_in_classroom
from apps.users.models import User


@pytest.mark.django_db
def test_seating_setting_and_manager_chart_lifecycle():
    owner = User.objects.create_user(username="owner", email="owner@example.org", role="teacher")
    student = User.objects.create_user(username="student", email="student@example.org")
    contest = create_contest_in_classroom(owner=owner, students=[student])
    api = APIClient()
    api.force_authenticate(owner)
    detail = f"/api/v1/contests/{contest.id}/"
    chart = f"{detail}seat-plan/"
    assert api.get(chart).status_code == 404
    assert api.patch(detail, {"seating_enabled": True}, format="json").status_code == 200
    assert api.get(chart).data["version"] == 0
    payload = {"version": 0, "grid": [[str(student.id), None, "", False, False]]}
    assert api.put(chart, payload, format="json").status_code == 200
    assert api.put(chart, payload, format="json").status_code == 409
    for invalid in [[[str(student.id)] * 2], [["unknown"]], [[True]], [["false"]], [[""], ["", None]]]:
        assert api.put(chart, {"grid": invalid, "version": 1}, format="json").status_code == 400
    assert api.patch(detail, {"seating_enabled": False}, format="json").status_code == 200
    assert api.get(chart).status_code == 404
    assert api.patch(detail, {"seating_enabled": True}, format="json").status_code == 200
    assert api.get(chart).data == {**payload, "version": 1}
    api.force_authenticate(student)
    assert api.get(chart).status_code in (403, 404)
    assert api.put(chart, payload, format="json").status_code in (403, 404)


@pytest.mark.django_db
def test_room_roster_distinguishes_pending_check_in_from_confirmed_entry():
    from apps.contests.models import ExamEvent, ExamEvidenceFrame

    owner = User.objects.create_user(username="proctor", email="proctor@example.org", role="teacher")
    student = User.objects.create_user(username="candidate", email="candidate@example.org")
    contest = create_contest_in_classroom(owner=owner, students=[student], seating_enabled=True,
                                          attendance_check_enabled=True, attendance_photo_policy="room_and_selfie")
    api = APIClient()
    api.force_authenticate(owner)
    def check_in_state():
        return api.get(f"/api/v1/contests/{contest.id}/participants/").data[0]["check_in_state"]

    assert check_in_state() == "missing"
    event = ExamEvent.objects.create(contest=contest, user=student, event_type="attendance_check_in")
    assert check_in_state() == "pending"
    for n in range(2):
        ExamEvidenceFrame.objects.create(contest=contest, user=student, exam_event=event,
            source_module=ExamEvidenceFrame.SourceModule.ATTENDANCE, status=ExamEvidenceFrame.Status.UPLOADED,
            object_key=f"room-{n}.webp", client_captured_at_ms=n + 1)
        assert check_in_state() == ("pending" if n == 0 else "confirmed")
    ExamEvent.objects.create(contest=contest, user=student, event_type="attendance_check_in")
    assert check_in_state() == "confirmed"


@pytest.mark.django_db
def test_projected_room_only_exposes_display_names_and_seat_layout():
    owner = User.objects.create_user(username="projector", email="teacher@example.org", role="teacher")
    named = User.objects.create_user(username="private-handle", email="named@example.org")
    unnamed = User.objects.create_user(username="private-student-id", email="unnamed@example.org")
    named.profile.display_name = "示範學生"
    named.profile.save(update_fields=["display_name"])
    contest = create_contest_in_classroom(owner=owner, students=[named, unnamed], seating_enabled=True)
    api = APIClient()
    api.force_authenticate(owner)
    root = f"/api/v1/contests/{contest.id}/"
    doors = {"front": "left", "rear": "right"}
    assert api.put(f"{root}seat-plan/", {
        "doors": {**doors, "front": "unknown"}, "grid": [[""]], "version": 0,
    }, format="json").status_code == 400
    assert api.put(f"{root}seat-plan/", {
        "doors": doors,
        "version": 0, "grid": [[str(named.id), None, str(unnamed.id), False]],
    }, format="json").status_code == 200
    plan = api.get(f"{root}seat-plan/").data
    assert plan.pop("doors") == doors
    # Older editors that only update the grid must preserve both doors.
    assert api.put(f"{root}seat-plan/", plan, format="json").data["doors"] == doors
    response = api.get(f"{root}seat-projection/")
    assert response.status_code == 200
    assert response.data == {"grid": [["示範學生", None, "", False]], "version": 2, "doors": doors}
    api.force_authenticate(named)
    assert api.get(f"{root}seat-projection/").status_code in (403, 404)
    api.force_authenticate(owner)
    assert api.patch(root, {"seating_enabled": False}, format="json").status_code == 200
    assert api.get(f"{root}seat-projection/").status_code == 404
