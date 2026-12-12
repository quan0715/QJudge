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
    payload = {"version": 0, "grid": [[str(student.id), None, ""]]}
    assert api.put(chart, payload, format="json").status_code == 200
    assert api.put(chart, payload, format="json").status_code == 409
    for invalid in [[[str(student.id)] * 2], [["unknown"]], [[""], ["", None]]]:
        assert api.put(chart, {"grid": invalid, "version": 1}, format="json").status_code == 400
    assert api.patch(detail, {"seating_enabled": False}, format="json").status_code == 200
    assert api.get(chart).status_code == 404
    assert api.patch(detail, {"seating_enabled": True}, format="json").status_code == 200
    assert api.get(chart).data == {**payload, "version": 1}
    api.force_authenticate(student)
    assert api.get(chart).status_code in (403, 404)
    assert api.put(chart, payload, format="json").status_code in (403, 404)
