import asyncio
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import results  # noqa: E402
import server  # noqa: E402
from django_client import _error  # noqa: E402

CONTEST = "11111111-1111-1111-1111-111111111111"
CLASSROOM = "22222222-2222-2222-2222-222222222222"
PROBLEM = "33333333-3333-3333-3333-333333333333"


def run(coro):
    return asyncio.run(coro)


def call(action, **kwargs):
    return run(server.qjudge_results(action, object(), **kwargs))


@pytest.fixture
def api(monkeypatch):
    """Serve canned responses by path and record every request."""
    calls = []
    responses = {f"/api/v1/contests/{CONTEST}/": {"contest_type": "coding"}}

    async def fake_django_api(method, path, ctx, *, expect_envelope=False):
        calls.append((method, path))
        return responses[urlsplit(path).path]

    monkeypatch.setattr(results, "django_api", fake_django_api)
    return calls, responses


def test_gradebook_keeps_missing_scores_apart_from_zero(api):
    calls, responses = api
    payload = {
        "contests": [{"id": CONTEST, "max_score": 100.0}],
        "students": [
            {"user_id": 1, "username": "a", "scores": {CONTEST: 0.0}},
            {"user_id": 2, "username": "b", "scores": {CONTEST: None}},
        ],
    }
    responses[f"/api/v1/classrooms/{CLASSROOM}/gradebook/"] = {"data": payload, "meta": {}}

    assert call("gradebook", classroom_id=CLASSROOM) == payload
    assert calls == [("GET", f"/api/v1/classrooms/{CLASSROOM}/gradebook/")]


def test_standings_drop_account_details_but_keep_names(api):
    _calls, responses = api
    responses[f"/api/v1/contests/{CONTEST}/standings/"] = {
        "problems": [{"id": PROBLEM, "label": "A", "score": 100}],
        "standings": [
            {
                "rank": 1, "total_score": 100, "solved": 1, "time": 12, "display_name": "王小明",
                "user": {"id": 7, "username": "ming", "email": "ming@example.com", "last_login_at": "2026-01-01"},
                "problems": {PROBLEM: {"status": "AC", "score": 100}},
            },
            {"rank": 2, "total_score": 0, "user": {"id": "anon:abc"}, "anonymous_name": "水豚", "problems": {}},
        ],
    }

    result = call("standings", contest_id=CONTEST)

    first, second = result["standings"]
    assert (first["user_id"], first["username"], first["display_name"]) == (7, "ming", "王小明")
    assert first["problems"][PROBLEM]["score"] == 100
    assert "ming@example.com" not in str(result)
    assert (second["user_id"], second["username"], second["anonymous_name"]) == ("anon:abc", None, "水豚")


def test_list_submissions_covers_the_whole_exam_and_reports_the_next_page(api):
    calls, responses = api
    responses["/api/v1/submissions/"] = {
        "count": 250,
        "next": "http://backend/?page=3",
        "results": [{"id": "s-1", "user_id": 7, "username": "ming", "status": "WA", "score": 40, "is_rehearsal": False}],
    }

    result = call("list_submissions", contest_id=CONTEST, problem_id=PROBLEM, user_id=7, status="WA", page=2)

    assert parse_qs(urlsplit(calls[-1][1]).query) == {
        "contest": [CONTEST], "problem": [PROBLEM], "user": ["7"], "status": ["WA"],
        "include_all": ["true"], "page_size": ["100"], "page": ["2"],
    }
    assert (result["count"], result["page"], result["next_page"]) == (250, 2, 3)
    assert result["items"] == [
        {"submission_id": "s-1", "user_id": 7, "username": "ming", "status": "WA", "score": 40}
    ]


def test_last_page_of_submissions_has_no_next_page(api):
    _calls, responses = api
    responses["/api/v1/submissions/"] = {"count": 0, "next": None, "results": []}

    assert call("list_submissions", contest_id=CONTEST) == {"count": 0, "page": 1, "next_page": None, "items": []}


def test_get_submission_returns_code_and_cases_without_account_details(api):
    _calls, responses = api
    responses["/api/v1/submissions/s-1/"] = {
        "id": "s-1", "contest": CONTEST, "code": "print(1)", "status": "WA", "score": 0,
        "user": {"id": 7, "username": "ming", "email": "ming@example.com"},
        "problem": {"id": PROBLEM, "title": "A+B", "language_configs": []},
        "results": [{"id": 1, "status": "WA", "is_hidden": True, "input": None, "expected_output": None, "output": "1"}],
        "screen_events": [{"type": "blur"}],
    }

    result = call("get_submission", submission_id="s-1")

    assert (result["code"], result["username"], result["problem_title"]) == ("print(1)", "ming", "A+B")
    assert result["cases"] == [
        {"status": "WA", "is_hidden": True, "input": None, "expected_output": None, "output": "1"}
    ]
    assert "screen_events" not in result
    assert "ming@example.com" not in str(result)


@pytest.mark.parametrize("action", ["standings", "list_submissions"])
def test_paper_exams_are_redirected_instead_of_looking_empty(api, action):
    calls, responses = api
    responses[f"/api/v1/contests/{CONTEST}/"] = {"contest_type": "paper_exam"}

    result = call(action, contest_id=CONTEST)

    assert result["error"] is True
    assert "gradebook" in result["detail"]
    assert len(calls) == 1


@pytest.mark.parametrize(("action", "kwargs", "path"), [
    ("gradebook", {"classroom_id": CLASSROOM}, f"/api/v1/classrooms/{CLASSROOM}/gradebook/"),
    ("standings", {"contest_id": CONTEST}, f"/api/v1/contests/{CONTEST}/standings/"),
    ("list_submissions", {"contest_id": CONTEST}, "/api/v1/submissions/"),
    ("get_submission", {"submission_id": "s-1"}, "/api/v1/submissions/s-1/"),
])
def test_refusals_and_malformed_payloads_never_look_like_empty_results(api, action, kwargs, path):
    _calls, responses = api
    refused = _error("forbidden", status=403)
    responses[path] = refused
    assert call(action, **kwargs) == refused

    responses[path] = {"data": {}, "meta": {}} if action == "gradebook" else {}
    malformed = call(action, **kwargs)
    assert malformed["error"] is True
    assert malformed["status"] == 502


@pytest.mark.parametrize(("action", "kwargs", "detail"), [
    ("gradebook", {}, "classroom_id is required"),
    ("standings", {}, "contest_id is required"),
    ("list_submissions", {"contest_id": "1"}, "contest_id must be a UUID"),
    ("list_submissions", {"contest_id": CONTEST, "problem_id": "1"}, "problem_id must be a UUID"),
    ("list_submissions", {"contest_id": CONTEST, "page": 0}, "page starts at 1"),
    ("get_submission", {"submission_id": " "}, "submission_id is required"),
])
def test_invalid_arguments_are_rejected_before_any_request(api, action, kwargs, detail):
    calls, _responses = api
    assert call(action, **kwargs)["detail"].startswith(detail)
    assert calls == []


def test_submission_id_cannot_escape_its_path(api):
    calls, responses = api
    responses["/api/v1/submissions/..%2Fusers%2Fme/"] = _error("not found", status=404)
    call("get_submission", submission_id="../users/me")
    assert calls == [("GET", "/api/v1/submissions/..%2Fusers%2Fme/")]


def test_results_tool_is_annotated_read_only():
    tool = {tool.name: tool for tool in run(server.mcp.list_tools())}["qjudge_results"]
    assert tool.annotations.read_only_hint is True
    assert tool.annotations.destructive_hint is False
