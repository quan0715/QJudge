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
    with patch("apps.judge.terminal_task.terminal_store"):
        channels = [TerminalChannel(*scope, session, 'attempt') for scope in [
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


@pytest.mark.django_db
def test_terminal_rechecks_device_attempt_and_deadline_on_every_request():
    from datetime import timedelta
    from django.utils import timezone
    from rest_framework.test import APIClient
    from apps.users.models import User
    from apps.contests.models import ContestParticipant, ExamStatus
    from apps.contests.tests.classroom_candidates import create_contest_in_classroom
    from apps.problems.models import CodingProblem
    from apps.question_bank.models import ContestQuestionBinding, QuestionAsset

    owner = User.objects.create_user(username="owner", email="owner@example.com", role="teacher")
    student = User.objects.create_user(username="candidate", email="student@example.com")
    now = timezone.now()
    contest = create_contest_in_classroom(
        owner=owner, students=[student], name="Terminal", status="published",
        start_time=now - timedelta(hours=1), end_time=now + timedelta(hours=1),
        cheat_detection_enabled=False,
    )
    problem = CodingProblem.objects.create(created_by=owner, slug="terminal")
    ContestQuestionBinding.objects.create(
        contest=contest, coding_problem=problem, binding_type="coding",
        question_asset=QuestionAsset.objects.create(owner=owner, asset_type="coding", title="Test"),
    )
    participant = ContestParticipant.objects.create(
        contest=contest, user=student, exam_status=ExamStatus.IN_PROGRESS, started_at=now,
    )
    client = APIClient()
    client.force_authenticate(student, token={"session_jti": "login"})
    session = str(uuid4())

    def call(action="poll", device="exam"):
        data = {"action": action, "contest_id": str(contest.pk)}
        if action == "start":
            data.update(code="print(1)", language="python")
        else:
            data["session"] = session
        if action == "input":
            data["line"] = "8"
        return client.post(f"/api/v1/management/problems/{problem.pk}/terminal/",
                           data, format="json", HTTP_X_DEVICE_ID=device).status_code

    with patch("apps.problems.terminal.get_active_session") as active, patch(
        "apps.problems.views.handle_terminal", return_value={},
    ) as dispatch:
        active.return_value = {"device_id": "exam", "participant_id": participant.pk, "session_jti": "login"}
        assert call("start") == 200
        scope = dispatch.call_args.args[-2]
        dispatch.reset_mock()
        for action in ("start", "poll", "input", "stop"):
            assert call(action, "other") == 403
        client.force_authenticate(student, token={"session_jti": "other"})
        assert call() == 403
        client.force_authenticate(student, token={"session_jti": "login"})
        for state in (ExamStatus.NOT_STARTED, ExamStatus.LOCKED, ExamStatus.PAUSED, ExamStatus.SUBMITTED):
            participant.exam_status = state
            participant.save()
            assert call() == 403
        dispatch.assert_not_called()
        participant.exam_status = ExamStatus.IN_PROGRESS
        participant.integrity_attempt_id = uuid4()
        participant.save()
        assert call() == 200
        assert dispatch.call_args.args[-2] != scope
        active.return_value = None
        assert call() == 403
        active.return_value = {"device_id": "exam", "participant_id": participant.pk, "session_jti": "login"}
        contest.individual_duration_minutes = 10
        contest.save()
        participant.started_at = now - timedelta(minutes=12)
        participant.save()
        assert call() == 403
        client.force_authenticate(owner)
        assert call("start") == 200


def test_atomic_admission_stop_and_submission_priority(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from time import time
    from rest_framework.exceptions import Throttled
    from apps.judge import terminal_task as task

    store = task.terminal_store()
    prefix = f"test:{uuid4()}"
    monkeypatch.setattr(task, "SLOTS", prefix + ":slots")
    monkeypatch.setattr(task, "SUBMISSIONS", prefix + ":formal")
    channels = [TerminalChannel(*(uuid4() for _ in range(5))) for _ in range(24)]
    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            accepted = list(pool.map(lambda ch: ch.start(None), channels))
        active = [ch for ch, ok in zip(channels, accepted) if ok]
        assert len(active) == task.MAX_SESSIONS
        a, b, c, d = active
        a.stop()
        assert not a.claim()
        assert store.zcard(task.SLOTS) == 3
        assert b.claim() == 1
        assert not b.claim()
        b.running()
        for _ in range(32):
            b.exchange({"action": "input", "line": "8"}, None)
        with pytest.raises(Throttled):
            b.exchange({"action": "input", "line": "8"}, None)
        b.stop()
        assert not b.active() and not b.read()
        assert store.get(b.owner) == b.session.encode()
        b.finish("stopped")
        assert not store.exists(b.owner)
        c.exchange({"action": "poll"}, time() + 2)
        assert 0 < store.pttl(c.lease) <= 2000
        store.delete(c.lease)
        assert c.exchange({"action": "poll"}, None)["status"] == "expired"
        assert not c.claim()
        store.rpush(task.SUBMISSIONS, "pending")
        assert d.claim() == -1
        d.finish("busy")
        free = channels[accepted.index(0)]
        assert not free.start(None)
        assert not store.zcard(task.SLOTS)
    finally:
        store.delete(task.SLOTS, task.SUBMISSIONS, *[
            key for ch in channels for key in (ch.owner, ch.owner + ":start", ch.key, ch.lease, ch.stdin, ch.stdout)
        ])
