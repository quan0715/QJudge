"""Exercise Locust users with in-memory HTTP responses. No users are spawned."""
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from locust.event import EventHook
from locust.exception import StopTest, StopUser

# Locust normally puts the locustfile's directory on the import path.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from helpers import data
from safety import enforce_safety_limits
from users.burst import BurstSubmitUser
from users.paper_exam import PaperExamUser


def response(body, status=200):
    reply = MagicMock(status_code=status)
    reply.json.return_value = body
    reply.__enter__.return_value = reply
    return reply


def test_paper_student_logs_in_starts_saves_and_finishes(monkeypatch):
    monkeypatch.setattr(data, "CONTEST_ID", None)
    contest = "cc92768c-8274-4816-8cab-c07476adbdcd"
    path = f"/api/v1/contests/{contest}"
    client = MagicMock(headers={})
    client.post.side_effect = [
        response({"data": {"access_token": "token"}, "meta": {}}),
        response({"status": "started"}),
        response({}),
        response({}),
    ]
    client.get.side_effect = [
        response({"results": [{"id": contest, "name": data.CONTEST_NAME}], "next": None}),
        response({"contest_type": "paper_exam"}),
        response([{"id": "q", "question_type": "single_choice", "options": ["A", "B"]}]),
    ]
    user = PaperExamUser.__new__(PaperExamUser)
    user.client = client
    user.on_start()
    user.autosave_answer()
    user.on_stop()

    login, start, save, end = client.post.call_args_list
    assert login.args == ("/api/v1/auth/login/password",)
    assert login.kwargs["json"]["identifier"].endswith("@test.com")
    assert client.headers["X-Device-Id"] == login.kwargs["json"]["device_id"]
    assert client.headers["Authorization"] == "Bearer token"
    assert start.args == (f"{path}/exam/start/",)
    assert save.args == (f"{path}/exam-answers/submit/",)
    assert save.kwargs["json"]["answer"]["selected"] in (0, 1)
    assert end.args == (f"{path}/exam/end/",)


@pytest.mark.parametrize("status,reason", [
    (400, "already finished this exam"),
    (409, "active for this exam session"),
])
def test_unusable_attempt_counts_as_a_failed_start(monkeypatch, status, reason):
    monkeypatch.setattr(data, "CONTEST_ID", "contest")
    denied = response({}, status)
    denied.text = reason
    user = PaperExamUser.__new__(PaperExamUser)
    user.client = MagicMock(headers={})
    user.client.post.side_effect = [response({"data": {"access_token": "token"}}), denied]

    with pytest.raises(StopUser):
        user.on_start()
    denied.failure.assert_called_once()
    denied.success.assert_not_called()
    user.client.get.assert_not_called()


def test_burst_submission_uses_the_problem_uuid_from_contest_detail():
    contest = "7974908e-30b5-48ec-8483-17c421be5290"
    problem = "de8f28d0-1a83-4361-a87c-9fe9829c7ac3"
    user = BurstSubmitUser.__new__(BurstSubmitUser)
    user.contest_id = contest
    user.client = MagicMock()
    user.client.get.return_value = response({"problems": [
        {"id": "binding", "problem_id": problem, "title": "A+B Problem"},
    ]})
    user.client.post.side_effect = [response({}), response({}, 201)]

    with pytest.raises(StopUser):
        user.burst_submit()

    start, submit = user.client.post.call_args_list
    assert start.args == (f"/api/v1/contests/{contest}/exam/start/",)
    assert submit.args == ("/api/v1/submissions/",)
    assert submit.kwargs["json"]["problem"] == problem
    assert submit.kwargs["json"]["contest"] == contest


@pytest.mark.parametrize("kind", ["true_false", "multiple_choice", "short_answer"])
def test_autosave_uses_the_student_answer_format(kind):
    question = {"id": "q", "question_type": kind, "options": ["A", "B", "C"]}
    if kind == "short_answer":
        question["answer_format"] = "open_document"
    answer = data.random_exam_answer_payload([question])["answer"]
    if kind == "true_false":
        assert answer["selected"] in (0, 1)
    elif kind == "multiple_choice":
        assert answer["selected"]
        assert set(answer["selected"]) <= {0, 1, 2}
        assert len(set(answer["selected"])) == len(answer["selected"])
    else:
        assert answer["document"]["version"] == 1
        assert answer["document"]["nodes"][0]["children"][0]["text"]


def test_unacknowledged_burst_stops_at_the_locust_event_boundary(monkeypatch):
    monkeypatch.delenv("LT_ALLOW_HIGH_RISK_BURST", raising=False)
    environment = SimpleNamespace(
        user_classes=[BurstSubmitUser],
        parsed_options=SimpleNamespace(tags=[], spawn_rate=120),
    )
    hook = EventHook()
    hook.add_listener(enforce_safety_limits)
    with pytest.raises(StopTest):
        hook.fire(environment=environment)
