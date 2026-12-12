from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest

from apps.problems.terminal import TerminalChannel, TerminalSerializer


@pytest.mark.parametrize("line", ["", "  8 9 ", "中文"])
def test_input_preserves_spaces_and_empty_lines(line):
    serializer = TerminalSerializer(data={
        "action": "input", "contest_id": uuid4(), "session": uuid4(), "line": line,
    })
    assert serializer.is_valid(), serializer.errors
    assert serializer.validated_data["line"] == line


@pytest.mark.parametrize("line", ["two\nlines", "\x03", "x" * 1025, "\x1b[2J"])
def test_invalid_lines_are_rejected(line):
    serializer = TerminalSerializer(data={
        "action": "input", "contest_id": uuid4(), "session": uuid4(), "line": line,
    })
    assert not serializer.is_valid()


def test_session_keys_bind_student_contest_and_problem():
    session = uuid4()
    with patch("apps.problems.terminal.terminal_store"):
        channels = [TerminalChannel(*scope, session) for scope in [
            (1, 1, 1), (2, 1, 1), (1, 2, 1), (1, 1, 2),
        ]]
    assert len({channel.key for channel in channels}) == 4


def test_unauthorized_participant_never_opens_a_terminal():
    from rest_framework.test import APIRequestFactory, force_authenticate
    from django.urls import resolve
    from apps.submissions.access_policy import SubmissionAccessError, SubmissionAccessPolicy
    url = f"/api/v1/management/problems/{uuid4()}/terminal/"
    match = resolve(url)
    request = APIRequestFactory().post(url, {
        "contest_id": str(uuid4()), "action": "start", "language": "cpp", "code": "int main(){}",
    }, format="json")
    force_authenticate(request, user=SimpleNamespace(is_authenticated=True, pk=uuid4()))
    with patch("django.shortcuts.get_object_or_404"), patch(
        "apps.problems.terminal.TerminalThrottle.allow_request", return_value=True,
    ), patch.object(
        SubmissionAccessPolicy, "enforce_problem_access", side_effect=SubmissionAccessError("paused"),
    ), patch("apps.problems.views.handle_terminal") as start:
        response = match.func(request, **match.kwargs)
    assert response.status_code == 403
    start.assert_not_called()
