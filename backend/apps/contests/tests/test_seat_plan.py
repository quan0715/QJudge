import pytest
from rest_framework.test import APIClient

from apps.contests.tests.classroom_candidates import create_contest_in_classroom
from apps.contests.views.seating import _initial_grid
from apps.users.models import User


@pytest.mark.parametrize("size", [0, 1, 2, 17, 24, 30, 31, 60, 999, 1599, 1600, 1601])
def test_initial_grid_fits_roster_within_room_limits(size):
    grid = _initial_grid(size)
    assert 1 <= len(grid) <= 40
    assert 1 <= len(grid[0]) <= 40
    assert all(len(line) == len(grid[0]) for line in grid)
    cells = [cell for line in grid for cell in line]
    seats = min(max(1, size), 1600)
    assert cells[:seats] == [""] * seats
    assert all(type(gap) is int and gap == 0 for gap in cells[seats:])
    if size == 60:
        assert (len(grid), len(grid[0])) == (6, 10)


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
    assert api.get(chart).data == {"version": 0, "grid": [[""]]}
    assert api.get(f"{detail}seat-projection/").data["grid"] == [[""]]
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
    assert api.get(f"{root}seat-plan/").data["grid"] == [["", ""]]
    doors = {"front": "left", "rear": "right"}
    assert api.put(f"{root}seat-plan/", {
        "doors": {**doors, "front": "unknown"}, "grid": [[""]], "version": 0,
    }, format="json").status_code == 400
    assert api.put(f"{root}seat-plan/", {
        "doors": doors,
        "version": 0, "grid": [[str(named.id), None, str(unnamed.id), False, 0]],
    }, format="json").status_code == 200
    plan = api.get(f"{root}seat-plan/").data
    assert plan.pop("doors") == doors
    assert plan["grid"][0][3] is False
    assert type(plan["grid"][0][4]) is int and plan["grid"][0][4] == 0
    # Older editors that only update the grid must preserve both doors.
    assert api.put(f"{root}seat-plan/", plan, format="json").data["doors"] == doors
    response = api.get(f"{root}seat-projection/")
    assert response.status_code == 200
    assert response.data == {"grid": [["示範學生", None, "", False, 0]], "version": 2, "doors": doors}
    assert response.data["grid"][0][3] is False
    assert type(response.data["grid"][0][4]) is int
    api.force_authenticate(named)
    assert api.get(f"{root}seat-projection/").status_code in (403, 404)
    api.force_authenticate(owner)
    assert api.patch(root, {"seating_enabled": False}, format="json").status_code == 200
    assert api.get(f"{root}seat-projection/").status_code == 404


@pytest.mark.django_db
def test_candidate_can_locate_only_their_own_seat_before_starting():
    from datetime import timedelta

    from django.utils import timezone

    from apps.contests.models import ExamSeatPlan, ExamStatus

    owner = User.objects.create_user(username="teacher", email="owner@example.org", role="teacher")
    me, other, waiting, outsider = [
        User.objects.create_user(username=name, email=f"{name}@example.org")
        for name in ("me", "other", "waiting", "outsider")
    ]
    contest = create_contest_in_classroom(
        owner=owner, students=[me, other, waiting], seating_enabled=True, status="published",
        start_time=timezone.now() + timedelta(hours=1), end_time=timezone.now() + timedelta(hours=2),
    )
    root = f"/api/v1/contests/{contest.pk}/"
    url = root + "my-seat/"
    api = APIClient()
    assert api.get(url).status_code in (401, 403, 404)
    api.force_authenticate(outsider)
    assert api.get(url).status_code in (403, 404)
    api.force_authenticate(me)
    assert api.get(url).data == {"seat": None}
    doors = {"front": "left", "rear": "none"}
    plan = ExamSeatPlan.objects.create(
        contest=contest, version=1, doors=doors,
        grid=[[str(other.pk), None, False], [0, None, str(me.pk)]],
    )
    result = api.get(url, {"user_id": other.pk})
    assert result.status_code == 200
    assert "no-store" in result["Cache-Control"]
    assert result.json() == {"seat": {
        "row": 2, "column": 3, "doors": doors, "grid": [["", None, False], [0, None, ""]],
    }}
    assert result.json()["seat"]["grid"][0][2] is False
    assert type(result.json()["seat"]["grid"][1][0]) is int
    assert not contest.registrations.exists()
    contest.registrations.create(user=me, exam_status=ExamStatus.NOT_STARTED)
    assert api.get(url).json() == result.json()
    api.force_authenticate(waiting)
    assert api.get(url).data == {"seat": None}
    api.force_authenticate(other)
    assert api.get(url).data["seat"]["column"] == 1
    plan.grid = [["", str(other.pk)]]
    plan.save()
    assert api.get(url).data["seat"]["column"] == 2
    assert api.put(url, {}, format="json").status_code == 405
    contest.registrations.create(user=other, exam_status=ExamStatus.IN_PROGRESS)
    assert api.get(url).status_code == 404
    api.force_authenticate(me)
    assert api.get(url).data == {"seat": None}
    contest.seating_enabled = False
    contest.save()
    assert api.get(url).status_code == 404
    contest.seating_enabled = True
    contest.results_published = True
    contest.save()
    assert api.get(url).status_code == 404
    contest.results_published = False
    contest.start_time = timezone.now() - timedelta(hours=2)
    contest.end_time = timezone.now() - timedelta(hours=1)
    contest.save()
    assert api.get(url).status_code == 404


def test_validate_exclusions_without_changing_the_roster(monkeypatch):
    from apps.contests.views import seating

    monkeypatch.setattr(seating, "roster_user_ids", lambda contest: [1, 2])
    context = {"contest": object(), "excluded_user_ids": ["1", "3"]}

    def validate(grid, **options):
        payload = seating.SeatPlanSerializer(
            data={"version": 1, "grid": grid, **options}, context=context,
        )
        payload.is_valid()
        return payload

    grid = [["", None, "2", False, 0]]
    assert validate(grid).validated_data["excluded_user_ids"] == ["1"]
    assert validate(grid, excluded_user_ids=["1", "3"]).validated_data["excluded_user_ids"] == ["1"]
    assert validate(grid, excluded_user_ids=[]).validated_data["excluded_user_ids"] == []
    assert validate([["1"]]).errors
    assert not validate([["1"]], excluded_user_ids=[]).errors
    for ids in (["1", "1"], ["2"], ["99"], [None], "1"):
        assert validate(grid, excluded_user_ids=ids).errors


@pytest.mark.django_db
def test_exclusions_are_per_plan_versioned_and_private():
    from datetime import timedelta
    from django.utils import timezone

    teacher, first, second = [
        User.objects.create_user(username=name, email=f"{name}@example.org", role=role)
        for name, role in (("owner", "teacher"), ("first", "student"), ("second", "student"))
    ]
    contest = create_contest_in_classroom(
        owner=teacher, students=[first, second], seating_enabled=True, status="published",
        start_time=timezone.now() + timedelta(hours=1), end_time=timezone.now() + timedelta(hours=2),
    )
    root = f"/api/v1/contests/{contest.pk}/"
    chart = root + "seat-plan/"
    api = APIClient()
    api.force_authenticate(teacher)
    a, b = str(first.pk), str(second.pk)
    plan = {"version": 0, "grid": [["", None, b]], "excluded_user_ids": [a]}
    for ids in ([b], [a, a], ["unknown"]):
        assert api.put(chart, {**plan, "excluded_user_ids": ids}, format="json").status_code == 400
    assert api.put(chart, plan, format="json").status_code == 200
    assert api.get(chart).data == {**plan, "version": 1}
    assert api.put(chart, {**plan, "excluded_user_ids": []}, format="json").status_code == 409
    assert "excluded_user_ids" not in api.get(root + "seat-projection/").data
    # Older clients cannot reset exclusions or seat an excluded student.
    assert api.put(chart, {"version": 1, "grid": [[a, b]]}, format="json").status_code == 400
    updated = api.put(chart, {"version": 1, "grid": [["", b]]}, format="json")
    assert updated.data["excluded_user_ids"] == [a]
    api.force_authenticate(first)
    assert api.get(root + "my-seat/").data == {"seat": None, "excluded": True}
    assert api.get(chart).status_code in (403, 404)
    api.force_authenticate(second)
    assert api.get(root + "my-seat/").data == {"seat": {"row": 1, "column": 2, "grid": [["", ""]]}}
    api.force_authenticate(teacher)
    restored = api.put(chart, {"version": 2, "grid": [[a, b]], "excluded_user_ids": []}, format="json")
    assert restored.status_code == 200
    api.force_authenticate(first)
    assert api.get(root + "my-seat/").data["seat"]["column"] == 1
    assert not contest.registrations.exists()
