import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import django_client  # noqa: E402
import server  # noqa: E402


def run(coro):
    return asyncio.run(coro)


@pytest.fixture(autouse=True)
def reset_shared_http_client():
    django_client._HTTP_CLIENT = None
    yield
    django_client._HTTP_CLIENT = None


def test_oauth_config_canonicalizes_trailing_slash():
    environment = os.environ.copy()
    environment["QJUDGE_PUBLIC_ORIGIN"] = "https://issuer.test/"

    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "import config; print(config.OAUTH_ISSUER_URL)",
        ],
        cwd=ROOT,
        env=environment,
        check=True,
        capture_output=True,
        text=True,
    )

    assert result.stdout.strip() == "https://issuer.test"


class DummyRequest:
    def __init__(self, headers=None):
        self.headers = headers or {}


class DummyRequestContext:
    def __init__(self, headers=None):
        self.request = DummyRequest(headers=headers)


class DummyContext:
    def __init__(self, headers=None):
        self.request_context = DummyRequestContext(headers=headers)


class FakeResponse:
    def __init__(self, status_code, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload
        self.text = text

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class FakeAsyncClient:
    def __init__(self, response, recorder, timeout=None):
        self._response = response
        self._recorder = recorder
        self.timeout = timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return None

    async def request(self, **kwargs):
        self._recorder.append(kwargs)
        return self._response

    async def get(self, url, **kwargs):
        self._recorder.append({"url": url, **kwargs})
        return self._response


class StaticJwksClient:
    def __init__(self, public_key):
        self._public_key = public_key

    def get_signing_key_from_jwt(self, token):
        return type("SigningKey", (), {"key": self._public_key})()


class RecordingFallback:
    def __init__(self, result=None):
        self._result = result
        self.tokens = []

    async def verify_token(self, token):
        self.tokens.append(token)
        return self._result


class FailingFallback:
    async def verify_token(self, token):
        raise AssertionError("JWT verification must not call the opaque fallback")


def contest_detail(*, contest_id="11111111-1111-1111-1111-111111111111", contest_type="paper_exam"):
    return {
        "id": contest_id,
        "contest_type": contest_type,
        "has_exam_attempts": False,
    }


def test_django_api_forwards_auth_header_and_json_body(monkeypatch):
    calls = []
    response = FakeResponse(200, payload={"ok": True})

    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )

    ctx = DummyContext(headers={"authorization": "Bearer token"})
    result = run(
        server.django_api(
            "POST",
            "/api/v1/demo/",
            ctx,
            json_body={"hello": "world"},
        )
    )

    assert result == {"ok": True}
    assert calls == [{
        "method": "POST",
        "url": f"{server.DJANGO_BASE_URL}/api/v1/demo/",
        "headers": {"X-Forwarded-Proto": server.DJANGO_FORWARDED_PROTO, "Authorization": "Bearer token"},
        "json": {"hello": "world"},
        "timeout": 30.0,
    }]


def test_django_api_returns_success_for_204(monkeypatch):
    calls = []
    response = FakeResponse(204)
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )

    result = run(server.django_api("DELETE", "/api/v1/demo/", DummyContext()))

    assert result == {"status": "success"}


def test_django_api_maps_httpx_connect_error_to_error_dict(monkeypatch):
    """Uncaught httpx errors become FastMCP ToolError with empty str(e); django_api must not raise."""

    class RaisingClient:
        def __init__(self, timeout=None):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def request(self, **kwargs):
            raise httpx.ConnectError("connection refused")

    monkeypatch.setattr(django_client.httpx, "AsyncClient", RaisingClient)

    result = run(server.django_api("GET", "/api/v1/demo/", DummyContext()))

    assert result["error"] is True
    assert "connection refused" in result["detail"]
    assert result.get("status") == 502


def test_django_api_wraps_json_error_payload(monkeypatch):
    response = FakeResponse(400, payload={"message": "bad request"})
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, [], timeout=timeout),
    )

    result = run(server.django_api("GET", "/api/v1/demo/", DummyContext()))

    assert result == {
        "error": True,
        "errors": ["message: bad request"],
        "status": 400,
    }


def test_django_api_wraps_non_json_error_payload(monkeypatch):
    response = FakeResponse(502, payload=ValueError("boom"), text="upstream failed")
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, [], timeout=timeout),
    )

    result = run(server.django_api("GET", "/api/v1/demo/", DummyContext()))

    assert result == {
        "error": True,
        "errors": ["raw: upstream failed"],
        "status": 502,
    }


def test_django_api_handles_custom_exception_handler_format(monkeypatch):
    """Django's custom_exception_handler wraps errors as {success: false, error: {message, details}}."""
    payload = {
        "success": False,
        "error": {
            "code": "INVALID",
            "message": "Validation failed",
            "details": {
                "title": ["This field is required."],
                "test_cases": ["weight_percent total must equal 100"],
            },
        },
    }
    response = FakeResponse(400, payload=payload)
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, [], timeout=timeout),
    )

    result = run(server.django_api("POST", "/api/v1/demo/", DummyContext()))

    assert result["error"] is True
    assert result["status"] == 400
    assert "title: This field is required." in result["errors"]
    assert "test_cases: weight_percent total must equal 100" in result["errors"]


def test_django_api_handles_custom_exception_handler_message_only(monkeypatch):
    """Custom exception handler with message but no field-level details."""
    payload = {
        "success": False,
        "error": {
            "code": "PERMISSION_DENIED",
            "message": "You do not have permission to perform this action.",
        },
    }
    response = FakeResponse(403, payload=payload)
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, [], timeout=timeout),
    )

    result = run(server.django_api("GET", "/api/v1/demo/", DummyContext()))

    assert result["error"] is True
    assert result["status"] == 403
    assert result["errors"] == ["You do not have permission to perform this action."]


def test_qjudge_browse_builds_encoded_query(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None, expect_envelope=False):
        calls.append({
            "method": method,
            "path": path,
            "json_body": json_body,
        })
        return {"data": [], "meta": {"pagination": {"count": 0, "next": None, "previous": None}}}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_browse(
            "list_classrooms",
            DummyContext(),
            search="algo & ds",
        )
    )

    assert result == {"count": 0, "items": []}
    assert calls[0] == {
        "method": "GET",
        "path": "/api/v1/classrooms/?scope=manage&search=algo+%26+ds",
        "json_body": None,
    }


def test_qjudge_contest_manager_reorder_exam_generates_orders(monkeypatch):
    captured = {}
    contest_uuid = "11111111-1111-1111-1111-111111111111"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == f"/api/v1/contests/{contest_uuid}/":
            return contest_detail(contest_id=contest_uuid)
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"status": "success"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_contest_manager(
            "reorder",
            DummyContext(),
            contest_id=contest_uuid,
            question_ids=["q3", "q1", "q2"],
        )
    )

    assert result == {"status": "success"}
    assert captured == {
        "method": "POST",
        "path": f"/api/v1/contests/{contest_uuid}/exam-questions/reorder/",
        "json_body": {
            "orders": [
                {"id": "q3", "order": 0},
                {"id": "q1", "order": 1},
                {"id": "q2", "order": 2},
            ]
        },
    }


def test_qjudge_contest_manager_reorder_coding(monkeypatch):
    captured = {}
    contest_uuid = "22222222-2222-2222-2222-222222222222"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == f"/api/v1/contests/{contest_uuid}/":
            return contest_detail(contest_id=contest_uuid, contest_type="coding")
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"status": "reordered"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_contest_manager(
            "reorder",
            DummyContext(),
            contest_id=contest_uuid,
            question_ids=["p1", "p2"],
        )
    )

    assert result == {"status": "reordered"}
    assert captured == {
        "method": "POST",
        "path": f"/api/v1/contests/{contest_uuid}/problems/reorder/",
        "json_body": {
            "orders": [
                {"id": "p1", "order": 0},
                {"id": "p2", "order": 1},
            ]
        },
    }


def test_verify_token_uses_canonical_users_me_path(monkeypatch):
    calls = []
    response = FakeResponse(200, payload={"id": "user-1"})
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )

    token = run(server.DjangoTokenVerifier().verify_token("token-123"))

    assert token is not None
    assert token.token == "token-123"
    assert calls == [{
        "url": f"{server.DJANGO_BASE_URL}/api/v1/users/me",
        "headers": {
            "Authorization": "Bearer token-123",
            "X-Forwarded-Proto": server.DJANGO_FORWARDED_PROTO,
        },
        "timeout": 10.0,
    }]


def test_verify_token_caches_successful_checks(monkeypatch):
    calls = []
    response = FakeResponse(200, payload={"id": "user-1"})
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )
    verifier = server.DjangoTokenVerifier()

    async def verify_twice():
        return await verifier.verify_token("token-123"), await verifier.verify_token("token-123")

    first, second = run(verify_twice())

    assert first is not None and second is not None
    assert len(calls) == 1


def test_verify_token_does_not_cache_rejections(monkeypatch):
    calls = []
    response = FakeResponse(401, payload={})
    monkeypatch.setattr(
        server.httpx,
        "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )
    verifier = server.DjangoTokenVerifier()

    async def verify_twice():
        return await verifier.verify_token("bad"), await verifier.verify_token("bad")

    assert run(verify_twice()) == (None, None)
    assert len(calls) == 2


def test_qjudge_exam_returns_fixed_errors():
    missing_question = run(server.qjudge_exam("get", "11111111-1111-1111-1111-111111111111", DummyContext()))
    no_update_fields = run(
        server.qjudge_exam(
            "update",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="q1",
        )
    )

    assert missing_question["error"] is True
    assert missing_question["detail"].startswith("question_id is required")
    assert no_update_fields["error"] is True
    assert no_update_fields["detail"].startswith("No fields to update")


def test_qjudge_grading_list_answers_returns_compact_projection(monkeypatch):
    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        return {"meta": {}, "data": [{
            "id": "ans-1",
            "question_id": "q-1",
            "question_prompt": "Long prompt",
            "question_type": "essay",
            "question_options": ["A", "B"],
            "max_score": 10,
            "answer": {"text": "hello"},
            "is_correct": None,
            "score": 7,
            "feedback": "ok",
            "participant_user_id": 99,
            "participant_username": "alice",
            "participant_display_name": "Alice",
            "created_at": "x",
            "updated_at": "y",
            "graded_at": "z",
        }]}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_grading(
            "list_answers",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="q-1",
        )
    )

    assert result == {
        "count": 1,
        "items": [{
            "exam_answer_id": "ans-1",
            "question_id": "q-1",
            "question_prompt": "Long prompt",
            "question_type": "essay",
            "max_score": 10,
            "participant_id": 99,
            "username": "alice",
            "display_name": "Alice",
            "answer": {"text": "hello"},
            "is_correct": None,
            "score": 7,
            "feedback": "ok",
            "graded_at": "z",
        }],
    }


def test_qjudge_grading_filters_by_the_participant_id_it_returns(monkeypatch):
    paths = []

    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        paths.append(path)
        return {"meta": {}, "data": []}

    monkeypatch.setattr(server, "django_api", fake_django_api)
    contest_id = "11111111-1111-1111-1111-111111111111"

    run(server.qjudge_grading("list_answers", contest_id, DummyContext(), participant_id="99"))

    assert paths == [f"/api/v1/contests/{contest_id}/exam-answers/all-answers/?user_id=99"]


def test_qjudge_grading_list_answers_grading_projection(monkeypatch):
    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        return {"meta": {}, "data": [{
            "id": "ans-1",
            "question_id": "q-1",
            "question_prompt": "Long prompt",
            "question_type": "essay",
            "max_score": 10,
            "answer": {"text": "hello"},
            "is_correct": None,
            "score": 7,
            "feedback": "第2點需再補充",
            "participant_user_id": 99,
            "participant_username": "alice",
            "participant_display_name": "Alice",
            "graded_at": "z",
        }]}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_grading(
            "list_answers",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="q-1",
            projection="grading",
        )
    )

    assert result == {
        "count": 1,
        "items": [{
            "index": 1,
            "exam_answer_id": "ans-1",
            "username": "alice",
            "answer_text": "hello",
            "original_score": 7,
            "original_feedback": "第2點需再補充",
        }],
    }


@pytest.mark.parametrize("status_code", [403, 404, 500])
def test_grading_preserves_backend_errors(monkeypatch, status_code):
    payload = {
        "errors": [{"code": "permission_denied", "message": "Cannot read answers",
                    "field": None, "details": {}}],
        "meta": {"request_id": "request-1"},
    }
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(FakeResponse(status_code, payload), [], timeout=timeout),
    )
    result = run(server.qjudge_grading(
        "list_answers", "11111111-1111-1111-1111-111111111111",
        DummyContext(), projection="grading",
    ))
    assert result == {**payload, "error": True, "status": status_code}


@pytest.mark.parametrize("payload", [None, {"unexpected": []}, ["invalid row"]])
def test_grading_rejects_malformed_success(monkeypatch, payload):
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(FakeResponse(200, payload), [], timeout=timeout),
    )
    result = run(server.qjudge_grading(
        "list_answers", "11111111-1111-1111-1111-111111111111",
        DummyContext(), projection="grading",
    ))
    assert result["error"] is True
    assert result["status"] == 502


def test_grading_accepts_empty_answer_list(monkeypatch):
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(FakeResponse(200, {"data": [], "meta": {}}), [], timeout=timeout),
    )
    result = run(server.qjudge_grading(
        "list_answers", "11111111-1111-1111-1111-111111111111",
        DummyContext(), projection="grading",
    ))
    assert result == {"count": 0, "items": []}


def test_qjudge_grading_question_detail_strips_participants_and_omitted_by_default(monkeypatch):
    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        return {"meta": {}, "data": {
            "question_id": "q-1",
            "responses": [{
                "exam_answer_id": "ans-1",
                "question_prompt": "Current prompt",
                "answer": {"text": "hello"},
            }],
            "option_distribution": [{
                "label": "A. Option",
                "count": 1,
                "participants": [{"participant_id": 1}],
            }],
            "omitted_count": 1,
            "omitted_participants": [{"participant_id": 2}],
        }}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_grading("question_detail", "11111111-1111-1111-1111-111111111111", DummyContext(), question_id="q-1"))

    assert result == {
        "question_id": "q-1",
        "responses": [{
            "exam_answer_id": "ans-1",
            "question_prompt": "Current prompt",
            "answer": {"text": "hello"},
        }],
        "option_distribution": [{
            "label": "A. Option",
            "count": 1,
        }],
        "omitted_count": 1,
    }


def test_qjudge_grading_dashboard_truncates_titles(monkeypatch):
    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        return {"meta": {}, "data": {
            "questions": [{
                "question_id": "q-1",
                "title": "x" * 130,
            }]
        }}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_grading("dashboard", "11111111-1111-1111-1111-111111111111", DummyContext()))

    assert len(result["questions"][0]["title"]) == 120
    assert result["questions"][0]["title"].endswith("…")


def test_qjudge_grading_grade_and_batch_grade_return_minimal_ack(monkeypatch):
    async def fake_django_api(method, path, ctx, *, expect_envelope, json_body=None):
        assert expect_envelope
        if path.endswith("/batch-grade/"):
            return {"meta": {}, "data": {
                "results": [
                    {"exam_answer_id": "1", "status": "ok"},
                    {"exam_answer_id": "2", "status": "error"},
                ],
                "graded_count": 1,
            }}
        return {"meta": {}, "data": {
            "id": "ans-1",
            "score": 8,
            "feedback": "ok",
        }}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    grade_result = run(
        server.qjudge_grading(
            "grade",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            exam_answer_id="ans-1",
            score=8,
        )
    )
    batch_result = run(
        server.qjudge_grading(
            "batch_grade",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            grades=[{"exam_answer_id": "1", "score": 8}],
        )
    )

    assert grade_result == {
        "status": "success",
        "exam_answer_id": "ans-1",
        "score": 8,
    }
    assert batch_result == {
        "status": "partial",
        "graded_count": 1,
        "error_count": 1,
        "errors": [{"exam_answer_id": "2", "status": "error"}],
    }


@pytest.mark.parametrize(
    ("kwargs", "detail"),
    [
        ({"action": "question_detail"}, "question_id is required"),
        ({"action": "grade", "exam_answer_id": None, "score": 5}, "exam_answer_id is required"),
        ({"action": "grade", "exam_answer_id": "ans-1", "score": None}, "score is required"),
        ({"action": "batch_grade", "grades": None}, "grades array is required"),
        ({"action": "ungrade", "exam_answer_id": None}, "exam_answer_id is required"),
    ],
)
def test_qjudge_grading_returns_fixed_errors(kwargs, detail):
    result = run(
        server.qjudge_grading(
            kwargs["action"],
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id=kwargs.get("question_id"),
            exam_answer_id=kwargs.get("exam_answer_id"),
            score=kwargs.get("score"),
            grades=kwargs.get("grades"),
        )
    )

    assert result["error"] is True
    assert result["detail"].startswith(detail)


def test_get_help_comes_from_the_tool_docstrings():
    summaries = run(server.qjudge_browse("get_help", DummyContext()))["tools"]
    tools = {tool.name: tool for tool in run(server.mcp.list_tools())}
    assert set(summaries) == set(tools)
    assert all(summaries.values())

    one = run(server.qjudge_browse("get_help", DummyContext(), tool_name="qjudge_exam"))
    assert one == {"tool": "qjudge_exam", "help": tools["qjudge_exam"].description}

    unknown = run(server.qjudge_browse("get_help", DummyContext(), tool_name="qjudge_bank"))
    assert "Unknown tool_name: qjudge_bank" in unknown["detail"]


# ---------- qjudge_browse tests ----------




# ---------- qjudge_exam import_from_bank tests ----------


def test_qjudge_exam_import_from_bank(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return [{"id": "eq-1"}]

    monkeypatch.setattr(server, "django_api", fake_django_api)

    items = [
        {"question_bank_id": "bank-1", "question_id": "q-1"},
        {"question_bank_id": "bank-1", "question_id": "q-2"},
    ]
    result = run(server.qjudge_exam("import_from_bank", "11111111-1111-1111-1111-111111111111", DummyContext(), items=items))

    assert result == [{"id": "eq-1"}]
    assert captured == {
        "method": "POST",
        "path": "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/import-from-bank/",
        "json_body": {"items": items},
    }


def test_qjudge_exam_import_from_bank_requires_items():
    result = run(server.qjudge_exam("import_from_bank", "11111111-1111-1111-1111-111111111111", DummyContext()))
    assert result["error"] is True
    assert "items" in result["detail"]


def test_qjudge_exam_create_passes_explanation(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"id": "eq-new"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_type="essay",
            prompt="Explain CAP theorem.",
            explanation="Consistency, availability, and partition tolerance trade off.",
            score=10,
        )
    )

    assert result == {"id": "eq-new"}
    assert captured == {
        "method": "POST",
        "path": "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/",
        "json_body": {
            "question_type": "essay",
            "prompt": "Explain CAP theorem.",
            "explanation": "Consistency, availability, and partition tolerance trade off.",
            "score": 10,
        },
    }


def test_qjudge_exam_update_passes_explanation(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"id": "eq-1"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "update",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="eq-1",
            explanation="Updated explanation",
            expected_revision="2026-04-03T00:05:32Z",
        )
    )

    assert result == {"id": "eq-1"}
    assert captured == {
        "method": "PATCH",
        "path": "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/eq-1/",
        "json_body": {"explanation": "Updated explanation", "expected_revision": "2026-04-03T00:05:32Z"},
    }


def test_qjudge_exam_update_passes_existing_grades_action(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        captured["json_body"] = json_body
        return {"id": "eq-1"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_exam(
            "update",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="eq-1",
            correct_answer=2,
            existing_grades_action="regrade",
        )
    )

    assert captured["json_body"] == {"correct_answer": 2, "existing_grades_action": "regrade"}


def test_qjudge_exam_correct_answer_schema_advertises_integer_indexes():
    schema = server.mcp._tool_manager.get_tool("qjudge_exam").parameters["properties"]["correct_answer"]

    assert {"type": "integer"} in schema["anyOf"]
    array_schema = next(variant for variant in schema["anyOf"] if variant.get("type") == "array")
    assert {"type": "integer"} in array_schema["items"]["anyOf"]
    assert {"type": "string"} in array_schema["items"]["anyOf"]


def test_qjudge_exam_create_converts_index_strings_for_objective_questions(monkeypatch):
    bodies = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        bodies.append(json_body)
        return {"id": "eq-new"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_exam(
            "create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_type="single_choice",
            prompt="Pick",
            options=["a", "b"],
            correct_answer="1",
        )
    )
    run(
        server.qjudge_exam(
            "create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_type="short_answer",
            prompt="1 + 0 = ?",
            correct_answer="1",
        )
    )

    assert bodies[0]["correct_answer"] == 1
    assert bodies[1]["correct_answer"] == "1"


def test_qjudge_exam_update_converts_index_string_using_current_question_type(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        calls.append((method, json_body))
        if method == "GET":
            return {"id": "eq-1", "question_type": "single_choice"}
        return {"id": "eq-1"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_exam(
            "update",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_id="eq-1",
            correct_answer="2",
            existing_grades_action="regrade",
        )
    )

    assert calls == [
        ("GET", None),
        ("PATCH", {"correct_answer": 2, "existing_grades_action": "regrade"}),
    ]


def test_qjudge_exam_batch_create_converts_index_strings(monkeypatch):
    bodies = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        bodies.append(json_body)
        return {"id": f"eq-{len(bodies)}"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            items=[
                {"question_type": "multiple_choice", "prompt": "Pick", "options": ["a", "b", "c"], "correct_answer": ["0", "2"]},
                {"question_type": "true_false", "prompt": "Sky is blue", "options": ["True", "False"], "correct_answer": "0"},
            ],
        )
    )

    assert [body["correct_answer"] for body in bodies] == [[0, 2], 0]


def test_qjudge_exam_rejects_existing_grades_action_outside_update():
    result = run(
        server.qjudge_exam(
            "create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            question_type="single_choice",
            prompt="Pick",
            options=["a", "b"],
            correct_answer=0,
            existing_grades_action="regrade",
        )
    )

    assert result["error"] is True
    assert "existing_grades_action" in result["detail"]


def test_qjudge_exam_batch_create_append(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        calls.append((method, path, json_body))
        return {"id": f"eq-{len(calls)}"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            mode="append",
            items=[
                {"question_type": "essay", "prompt": "Q1", "explanation": "E1", "score": 5},
                {"question_type": "single_choice", "prompt": "Q2", "options": ["A", "B"], "correct_answer": 0, "score": 3},
            ],
        )
    )

    assert result["status"] == "success"
    assert result["mode"] == "append"
    assert result["deleted_count"] == 0
    assert result["created_count"] == 2
    assert calls == [
        ("POST", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/", {"question_type": "essay", "prompt": "Q1", "explanation": "E1", "score": 5}),
        ("POST", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/", {"question_type": "single_choice", "prompt": "Q2", "score": 3, "options": ["A", "B"], "correct_answer": 0}),
    ]


def test_qjudge_exam_batch_create_rejects_unknown_fields_before_writing(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        calls.append(method)
        return contest_detail()

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            items=[
                {"question_type": "essay", "prompt": "Q1"},
                {"question_type": "essay", "prompt": "Q2", "points": 5},
            ],
        )
    )

    assert "items[2] has unknown fields: points" in str(result)
    assert "POST" not in calls


def test_qjudge_exam_batch_create_overwrite(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        calls.append((method, path, json_body))
        if method == "GET" and path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/":
            return [{"id": "old-1"}, {"id": "old-2"}]
        if method == "DELETE":
            return {"status": "success"}
        return {"id": f"new-{len(calls)}"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            mode="overwrite",
            items=[{"question_type": "essay", "prompt": "Fresh question", "score": 10}],
        )
    )

    assert result["status"] == "success"
    assert result["mode"] == "overwrite"
    assert result["deleted_count"] == 2
    assert result["created_count"] == 1
    assert calls == [
        ("GET", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/", None),
        ("POST", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/", {"question_type": "essay", "prompt": "Fresh question", "score": 10}),
        ("DELETE", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/old-1/", None),
        ("DELETE", "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/old-2/", None),
    ]


@pytest.mark.parametrize("arguments", [
    {"action": "delete", "question_id": "q1"},
    {"action": "batch_create", "mode": "overwrite", "items": [{"question_type": "essay", "prompt": "Q"}]},
])
def test_qjudge_exam_never_deletes_answers(monkeypatch, arguments):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        calls.append((method, path))
        return {**contest_detail(), "has_exam_attempts": True}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_exam(
        contest_id="11111111-1111-1111-1111-111111111111", ctx=DummyContext(), **arguments,
    ))

    assert result["status"] == 409
    assert calls == [("GET", "/api/v1/contests/11111111-1111-1111-1111-111111111111/")]


def test_qjudge_exam_batch_create_overwrite_keeps_old_questions_when_create_fails(monkeypatch):
    calls = []
    posts = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        calls.append((method, path))
        if method == "GET":
            return [{"id": "old-1"}]
        if method == "POST":
            posts.append(json_body)
            if len(posts) == 2:
                return {"error": True, "errors": ["bad question"], "status": 400}
            return {"id": "new-1"}
        return {"status": "success"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            mode="overwrite",
            items=[
                {"question_type": "essay", "prompt": "Q1"},
                {"question_type": "essay", "prompt": "Q2"},
            ],
        )
    )

    base = "/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions"
    assert result["error"] is True
    assert result["rolled_back"] == 1
    assert ("DELETE", f"{base}/old-1/") not in calls
    assert ("DELETE", f"{base}/new-1/") in calls


def test_qjudge_exam_batch_create_rollback_reports_only_successful_cleanups(monkeypatch):
    posts = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        if method == "POST":
            posts.append(json_body)
            if len(posts) == 3:
                return {"error": True, "errors": ["bad"], "status": 400}
            return {"id": f"new-{len(posts)}"}
        if method == "DELETE" and path.endswith("/new-1/"):
            return {"error": True, "errors": ["boom"], "status": 500}
        return {"status": "success"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            items=[{"question_type": "essay", "prompt": f"Q{i}"} for i in range(3)],
        )
    )

    assert result["rolled_back"] == 1
    assert result["rollback_failed_ids"] == ["new-1"]


def test_qjudge_exam_batch_create_validates_items_before_any_write(monkeypatch):
    calls = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        calls.append((method, path))
        return []

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            mode="overwrite",
            items=[{"question_type": "essay", "prompt": "Q1"}, {"question_type": "essay"}],
        )
    )

    assert result["error"] is True
    assert "items[2]" in result["detail"]
    assert calls == []


def test_qjudge_exam_batch_create_requires_valid_mode():
    result = run(
        server.qjudge_exam(
            "batch_create",
            "11111111-1111-1111-1111-111111111111",
            DummyContext(),
            mode="replace",
            items=[{"question_type": "essay", "prompt": "Q"}],
        )
    )
    assert result["error"] is True
    assert result["detail"].startswith("mode must be one of: append, overwrite")


def test_qjudge_exam_rejects_coding_contest(monkeypatch):
    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail(contest_type="coding")
        raise AssertionError("Should stop before exam-question endpoint call")

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_exam("create", "11111111-1111-1111-1111-111111111111", DummyContext(), question_type="essay", prompt="Q"))

    assert result == {
        "error": True,
        "detail": "qjudge_exam only supports paper_exam contests. This contest is coding. Use qjudge_coding_problems instead.",
        "status": 400,
    }


# ---------- qjudge_coding_problems tests (contest-scoped) ----------


def test_domain_additions_use_local_ids_across_all_coding_pages(monkeypatch):
    cid = "11111111-1111-4111-8111-111111111111"
    first = "22222222-2222-4222-8222-222222222222"
    second = "33333333-3333-4333-8333-333333333333"
    base = f"/api/v1/contests/{cid}/"
    current = {"revision": 3, "domains": [{"name": "Loops", "questions": [first]}]}
    writes = []

    async def api(method, path, ctx, *, json_body=None):
        if path == base:
            return contest_detail(contest_id=cid, contest_type="coding")
        if path == base + "problems/":
            return {"count": 2, "next": "?page=2", "results": [{"id": first}]}
        if path == base + "problems/?page=2":
            return {"count": 2, "next": None, "results": [{"id": second}]}
        assert path == base + "assessment-domains/"
        if method == "GET":
            return current
        assert method == "PUT"
        writes.append(json_body)
        return {**json_body, "revision": 4}

    monkeypatch.setattr(server, "django_api", api)
    def call(action, **kwargs):
        return run(server.qjudge_contest_manager(action, DummyContext(), contest_id=cid, **kwargs))

    assert call("get_domains") == current
    assert [row["id"] for row in call("list_problems")["results"]] == [first, second]
    existing = server.DomainAddition(name=" loops ", questions=[first])
    assert call("add_domains", revision=3, domains=[existing]) == current
    assert call("add_domains", revision=2, domains=[existing])["status"] == 409
    assert call("add_domains", domains=[existing])["error"]
    assert not writes

    result = call("add_domains", revision=3, domains=[
        server.DomainAddition(name="loops", questions=[second, second]),
        server.DomainAddition(name="Functions", questions=[second]),
    ])
    expected = [{"name": "Loops", "questions": [first, second]}, {"name": "Functions", "questions": [second]}]
    assert writes == [{"revision": 3, "domains": expected}]
    assert result == {"revision": 4, "domains": expected}
    assert current["domains"][0]["questions"] == [first]


@pytest.mark.parametrize("status", [403, 409])
@pytest.mark.parametrize("action,params", [
    ("add_domains", {"domains": [server.DomainAddition(
        name="Loops", questions=["22222222-2222-4222-8222-222222222222"],
    )]}),
    ("rename_domains", {"renames": [server.DomainRename(old_name="Arrays", new_name="Lists")]}),
    ("delete_domains", {"deletions": ["Arrays"]}),
])
def test_domain_edits_stop_on_denial_or_concurrent_edit(monkeypatch, status, action, params):
    calls = []

    async def api(method, path, ctx, *, json_body=None):
        calls.append(method)
        if method == "GET" and status == 409:
            return {"revision": 0, "domains": [{"name": "Arrays", "questions": []}]}
        return server._error("Rejected", status=status)

    monkeypatch.setattr(server, "django_api", api)
    result = run(server.qjudge_contest_manager(
        action, DummyContext(), contest_id="11111111-1111-4111-8111-111111111111", revision=0, **params,
    ))
    assert result["status"] == status
    assert calls == (["GET"] if status == 403 else ["GET", "PUT"])


def test_domain_edits_through_mcp_preserve_question_links(monkeypatch):
    from mcp.client import Client

    cid = "11111111-1111-4111-8111-111111111111"
    first = "22222222-2222-4222-8222-222222222222"
    second = "33333333-3333-4333-8333-333333333333"
    original = [
        {"name": "迴圈", "questions": [second, first]},
        {"name": "陣列", "questions": [first]},
        {"name": "矩陣", "questions": []},
    ]
    plan = {"revision": 1, "domains": original}
    writes = []

    async def api(method, path, ctx, *, json_body=None):
        assert path == f"/api/v1/contests/{cid}/assessment-domains/"
        if method == "GET":
            return plan
        assert method == "PUT"
        assert json_body["revision"] == plan["revision"]
        writes.append(json_body["domains"])
        plan.update(domains=json_body["domains"], revision=plan["revision"] + 1)
        return plan

    monkeypatch.setattr(server, "django_api", api)

    async def exercise():
        async with Client(server.mcp) as client:
            async def edit(action, revision, **params):
                result = await client.call_tool("qjudge_contest_manager", {
                    "contest_id": cid, "action": action, "revision": revision, **params,
                })
                assert not result.is_error
                return json.loads(result.content[0].text)

            renamed = await edit("rename_domains", 1, renames=[
                {"old_name": "迴圈", "new_name": "迴圈與累加運算"},
                {"old_name": "陣列", "new_name": "陣列區間加總"},
            ])
            assert renamed["revision"] == 2
            deleted = await edit("delete_domains", 2, deletions=["迴圈與累加運算", "矩陣"])
            assert deleted["revision"] == 3
            await edit("delete_domains", 3, deletions=["陣列區間加總"])

    run(exercise())
    expected = [
        {"name": "迴圈與累加運算", "questions": [second, first]},
        {"name": "陣列區間加總", "questions": [first]},
        {"name": "矩陣", "questions": []},
    ]
    assert writes == [expected, [expected[1]], []]


def test_invalid_domain_edits_never_write(monkeypatch):
    current = {"revision": 3, "domains": [
        {"name": "Loops", "questions": []}, {"name": "Arrays", "questions": []},
    ]}

    async def api(method, path, ctx):
        assert method == "GET"
        return current

    monkeypatch.setattr(server, "django_api", api)

    def call(action, **kwargs):
        return run(server.qjudge_contest_manager(
            action, DummyContext(), contest_id="11111111-1111-4111-8111-111111111111", **kwargs,
        ))

    def rename(old, new):
        return server.DomainRename(old_name=old, new_name=new)

    same = rename("Loops", "Loops")
    assert call("rename_domains", revision=3, renames=[same]) == current
    for edits in ([rename("Loops", " arrays ")], [rename("Loops", " ")],
                  [rename("Unknown", "X")], [same, same], []):
        assert call("rename_domains", revision=3, renames=edits)["error"]
    for names in ([], ["Loops", "Unknown"], ["Loops", "Loops"], [" "]):
        assert call("delete_domains", revision=3, deletions=names)["error"]
    assert call("delete_domains", deletions=["Loops"])["error"]
    assert call("delete_domains", revision=2, deletions=["Loops"])["status"] == 409
    assert call("rename_domains", revision=3, renames=[same], deletions=["Arrays"])["error"]
    assert call("update", name="Exam", deletions=["Loops"])["error"]


def test_qjudge_contest_manager_get_detail(monkeypatch):
    captured = {}
    contest_uuid = "33333333-3333-3333-3333-333333333333"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        captured["method"] = method
        captured["path"] = path
        return {"id": contest_uuid, "name": "T"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_contest_manager("get_detail", DummyContext(), contest_id=contest_uuid))

    assert result == {"id": contest_uuid, "name": "T"}
    assert captured == {"method": "GET", "path": f"/api/v1/contests/{contest_uuid}/"}


def test_qjudge_contest_manager_update_patches_only_given_settings(monkeypatch):
    captured = {}
    contest_uuid = "33333333-3333-3333-3333-333333333333"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        captured.update(method=method, path=path, json_body=json_body)
        return {"id": contest_uuid}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_contest_manager(
            "update",
            DummyContext(),
            contest_id=contest_uuid,
            name="New",
            allow_multiple_joins=False,
        )
    )

    assert captured == {
        "method": "PATCH",
        "path": f"/api/v1/contests/{contest_uuid}/",
        "json_body": {"name": "New", "allow_multiple_joins": False},
    }


def test_qjudge_contest_manager_update_sends_webcam_required_and_clear_fields(monkeypatch):
    captured = {}
    contest_uuid = "33333333-3333-3333-3333-333333333333"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        captured["json_body"] = json_body
        return {"id": contest_uuid}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(
        server.qjudge_contest_manager(
            "update",
            DummyContext(),
            contest_id=contest_uuid,
            webcam_required=False,
            clear_fields=["end_time"],
        )
    )

    assert captured["json_body"] == {"webcam_required": False, "end_time": None}


def test_qjudge_contest_manager_update_rejects_setting_and_clearing_the_same_field():
    result = run(
        server.qjudge_contest_manager(
            "update",
            DummyContext(),
            contest_id="33333333-3333-3333-3333-333333333333",
            end_time="2026-10-01T00:00:00Z",
            clear_fields=["end_time"],
        )
    )

    assert result["error"] is True
    assert "end_time" in result["detail"]


def test_update_schema_replaces_the_device_policy_with_webcam_required():
    tools = {tool.name: tool for tool in run(server.mcp.list_tools())}
    properties = tools["qjudge_contest_manager"].input_schema["properties"]

    assert "anticheat_device_policy" not in properties
    assert any(option.get("type") == "boolean" for option in properties["webcam_required"]["anyOf"])


def test_qjudge_contest_manager_update_requires_a_field():
    result = run(
        server.qjudge_contest_manager(
            "update", DummyContext(), contest_id="33333333-3333-3333-3333-333333333333"
        )
    )

    assert result["error"] is True


def test_qjudge_contest_manager_list_problems_coding(monkeypatch):
    captured = {}
    contest_uuid = "44444444-4444-4444-4444-444444444444"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == f"/api/v1/contests/{contest_uuid}/":
            return contest_detail(contest_id=contest_uuid, contest_type="coding")
        captured["method"] = method
        captured["path"] = path
        return [{"id": "b-1", "title": "A+B"}]

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_contest_manager("list_problems", DummyContext(), contest_id=contest_uuid))

    assert result == {"count": 1, "items": [{"id": "b-1", "title": "A+B"}]}
    assert captured == {"method": "GET", "path": f"/api/v1/contests/{contest_uuid}/problems/"}


def test_qjudge_contest_manager_list_problems_paper_exam(monkeypatch):
    captured = {}
    contest_uuid = "55555555-5555-5555-5555-555555555555"

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == f"/api/v1/contests/{contest_uuid}/":
            return contest_detail(contest_id=contest_uuid, contest_type="paper_exam")
        captured["method"] = method
        captured["path"] = path
        return [{"id": "eq-1"}]

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_contest_manager("list_problems", DummyContext(), contest_id=contest_uuid))

    assert result == {"count": 1, "items": [{"id": "eq-1"}]}
    assert captured == {"method": "GET", "path": f"/api/v1/contests/{contest_uuid}/exam-questions/"}


def test_qjudge_contest_manager_requires_contest_id():
    result = run(server.qjudge_contest_manager("list_problems", DummyContext()))
    assert result["error"] is True
    assert result["detail"].startswith("contest_id is required")


def test_qjudge_contest_manager_requires_uuid():
    result = run(server.qjudge_contest_manager("get_detail", DummyContext(), contest_id="1"))
    assert result["error"] is True
    assert result["status"] == 400
    assert 'contest_id must be a UUID string, got "1".' in result["detail"]


def test_qjudge_coding_problems_get(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="coding")
        captured["method"] = method
        captured["path"] = path
        return {"id": "44444444-4444-4444-4444-444444444444", "title": "A+B"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_coding_problems("get", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", binding_id="44444444-4444-4444-4444-444444444444"))

    assert result == {"id": "44444444-4444-4444-4444-444444444444", "title": "A+B"}
    assert captured == {"method": "GET", "path": "/api/v1/contests/22222222-2222-2222-2222-222222222222/problems/44444444-4444-4444-4444-444444444444/"}


def test_qjudge_coding_problems_get_requires_ids():
    assert run(server.qjudge_coding_problems("get", DummyContext()))["detail"].startswith("contest_id is required")
    assert run(
        server.qjudge_coding_problems("get", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222")
    )["detail"].startswith("binding_id is required")


def test_qjudge_coding_problems_create(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="coding")
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"id": "p-new"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_coding_problems("create", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", title="New Problem"))

    assert result["id"] == "p-new"
    assert "warnings" in result
    assert captured == {
        "method": "POST",
        "path": "/api/v1/contests/22222222-2222-2222-2222-222222222222/problems/",
        "json_body": {"title": "New Problem"},
    }


def test_qjudge_coding_problems_create_full(monkeypatch):
    """Create with all fields — no warnings."""
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="coding")
        captured["json_body"] = json_body
        return {"id": "p-new"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_coding_problems(
            "create", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", title="Full Problem",
            description="desc",
            input_description="in",
            output_description="out",
            test_cases=[{"input_data": "1", "output_data": "1", "weight_percent": 100}],
            language_configs=[{"language": "python", "template_code": "", "is_enabled": True, "order": 0}],
        )
    )

    assert result == {"id": "p-new"}
    assert "warnings" not in result
    assert captured["json_body"]["description"] == "desc"
    assert captured["json_body"]["language_configs"] == [
        {"language": "python", "template_code": "", "is_enabled": True, "order": 0}
    ]


@pytest.mark.parametrize("action,method", [("create", "POST"), ("update", "PATCH")])
def test_coding_fields_preserve_zero_empty_and_omitted(monkeypatch, action, method):
    contest_id = "22222222-2222-2222-2222-222222222222"
    binding_id = "44444444-4444-4444-4444-444444444444"
    calls = []

    async def fake_django_api(verb, path, ctx, *, json_body=None):
        if verb == "GET":
            return {"contest_type": "coding"}
        calls.append((verb, path, json_body))
        return {"id": binding_id}

    monkeypatch.setattr(server, "django_api", fake_django_api)
    fields = {"title": "題目", "hint": "", "max_score": 0, "test_cases": [], "language_configs": []}
    result = run(server.qjudge_coding_problems(
        action, DummyContext(), contest_id=contest_id, binding_id=binding_id,
        difficulty=None, **fields,
    ))
    suffix = "" if action == "create" else f"{binding_id}/"
    assert calls == [(method, f"/api/v1/contests/{contest_id}/problems/{suffix}", fields)]
    assert ("warnings" in result) == (action == "create")


def test_qjudge_coding_problems_update(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="coding")
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        return {"id": "44444444-4444-4444-4444-444444444444", "title": "Updated"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_coding_problems(
            "update", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", binding_id="44444444-4444-4444-4444-444444444444",
            description="new desc",
        )
    )

    assert result["id"] == "44444444-4444-4444-4444-444444444444"
    assert captured == {
        "method": "PATCH",
        "path": "/api/v1/contests/22222222-2222-2222-2222-222222222222/problems/44444444-4444-4444-4444-444444444444/",
        "json_body": {"description": "new desc"},
    }


def test_qjudge_coding_problems_update_requires_binding_id():
    result = run(server.qjudge_coding_problems("update", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222"))
    assert result["detail"].startswith("binding_id is required")


def test_qjudge_coding_problems_create_requires_fields():
    assert run(server.qjudge_coding_problems("create", DummyContext()))["detail"].startswith("contest_id is required")
    assert run(
        server.qjudge_coding_problems("create", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222")
    )["detail"].startswith("title is required")


@pytest.mark.parametrize("submissions", [0, 3])
def test_qjudge_coding_problems_delete_keeps_problems_with_submissions(monkeypatch, submissions):
    captured = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="coding")
        captured.append((method, path))
        if path.startswith("/api/v1/submissions/"):
            return {"count": submissions, "results": []}
        if method == "GET":
            return {"id": "problem-1"}
        return {"status": "success"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_coding_problems("delete", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", binding_id="44444444-4444-4444-4444-444444444444"))

    binding = "/api/v1/contests/22222222-2222-2222-2222-222222222222/problems/44444444-4444-4444-4444-444444444444/"
    lookups = [
        ("GET", binding),
        ("GET", "/api/v1/submissions/?contest=22222222-2222-2222-2222-222222222222&problem=problem-1&include_all=true&page_size=1"),
    ]
    if submissions:
        assert result["status"] == 409
        assert captured == lookups
    else:
        assert result == {"status": "success"}
        assert captured == [*lookups, ("DELETE", binding)]


def test_qjudge_coding_problems_delete_requires_ids():
    assert run(server.qjudge_coding_problems("delete", DummyContext()))["detail"].startswith("contest_id is required")
    assert run(
        server.qjudge_coding_problems("delete", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222")
    )["detail"].startswith("binding_id is required")


def test_tool_schemas_enumerate_supported_actions():
    tools = {tool.name: tool for tool in run(server.mcp.list_tools())}
    expected = {
        "qjudge_browse": {"list_classrooms", "get_classroom", "list_classroom_contests", "list_contests", "get_help"},
        "qjudge_contest_manager": {"create", "get_detail", "list_problems", "get_domains", "add_domains", "rename_domains", "delete_domains", "reorder", "update"},
        "qjudge_exam": {"get", "create", "update", "delete", "import_from_bank", "batch_create"},
        "qjudge_grading": {"list_answers", "question_detail", "dashboard", "grade", "batch_grade", "ungrade"},
        "qjudge_coding_problems": {"get", "create", "update", "delete"},
        "qjudge_appeals": {"list", "get", "send"},
        "qjudge_results": {"gradebook", "standings", "list_submissions", "get_submission"},
    }
    for name, actions in expected.items():
        assert set(tools[name].input_schema["properties"]["action"]["enum"]) == actions


def test_browse_list_contests_follows_pagination(monkeypatch):
    paths = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        paths.append(path)
        if path == "/api/v1/contests/?scope=manage":
            return {"results": [{"id": "11111111-1111-1111-1111-111111111111"}], "next": "http://backend/?page=2"}
        if path == "/api/v1/contests/?scope=manage&page=2":
            return {"results": [{"id": "22222222-2222-2222-2222-222222222222"}], "next": None}
        raise AssertionError(f"unexpected request: {path}")

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_browse("list_contests", DummyContext()))

    assert result["count"] == 2
    assert [row["contest_id"] for row in result["items"]] == [
        "11111111-1111-1111-1111-111111111111",
        "22222222-2222-2222-2222-222222222222",
    ]


def test_browse_list_contests_never_returns_a_partial_list(monkeypatch):
    async def fake_django_api(method, path, ctx, *, json_body=None):
        return {"results": [{"id": "11111111-1111-1111-1111-111111111111"}], "next": "http://backend/?page=99"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_browse("list_contests", DummyContext()))

    assert result["error"] is True
    assert "refusing incomplete results" in result["detail"]


def test_browse_list_contests_falls_back_to_descriptions(monkeypatch):
    async def fake_django_api(method, path, ctx, *, json_body=None):
        if "search=" in path:
            return {"results": [], "next": None}
        assert path == "/api/v1/contests/?scope=manage&status=draft"
        return {"results": [
            {"id": "1", "name": "Quiz", "description": "Loops and arrays", "contest_type": "coding"},
            {"id": "2", "name": "Final", "description": "", "contest_type": "paper_exam"},
        ], "next": None}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_browse("list_contests", DummyContext(), search="loops", status="draft"))

    assert [row["contest_id"] for row in result["items"]] == ["1"]


def test_code_runner_forwards_custom_cases(monkeypatch):
    bodies = []

    async def fake_django_api(method, path, ctx, *, json_body=None, timeout=30.0):
        bodies.append(json_body)
        return {"status": "AC"}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(server.qjudge_code_runner(
        "44444444-4444-4444-4444-444444444444", "python", "print(1)", DummyContext(),
        custom_test_cases=[
            server.CustomTestCase(input="3 4", expected_output="7"), server.CustomTestCase(input="5 6"),
        ],
    ))

    assert bodies[0]["custom_test_cases"] == [{"input": "3 4", "expected_output": "7"}, {"input": "5 6"}]


def test_exam_ids_are_encoded_as_single_path_segments(monkeypatch):
    paths = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/11111111-1111-1111-1111-111111111111/":
            return contest_detail()
        paths.append(path)
        return {}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(server.qjudge_exam("get", "11111111-1111-1111-1111-111111111111", DummyContext(), question_id="../x"))

    assert paths == ["/api/v1/contests/11111111-1111-1111-1111-111111111111/exam-questions/..%2Fx/"]


# ---------------------------------------------------------------------------
# qjudge_code_runner tests
# ---------------------------------------------------------------------------

def test_qjudge_code_runner(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None, timeout=30.0):
        captured["method"] = method
        captured["path"] = path
        captured["json_body"] = json_body
        captured["timeout"] = timeout
        return {"results": [{"status": "AC"}]}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(
        server.qjudge_code_runner(
            problem_id="44444444-4444-4444-4444-444444444444",
            language="python",
            code="print(1+2)",
            ctx=DummyContext(),
        )
    )

    assert result == {"results": [{"status": "AC"}]}
    assert captured == {
        "method": "POST",
        "path": "/api/v1/management/problems/44444444-4444-4444-4444-444444444444/test_run/",
        "json_body": {"language": "python", "code": "print(1+2)"},
        "timeout": 120.0,
    }


def test_qjudge_code_runner_requires_fields():
    assert run(server.qjudge_code_runner(problem_id="", language="py", code="x", ctx=DummyContext()))["detail"].startswith("problem_id is required")
    assert run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="", code="x", ctx=DummyContext()))["detail"].startswith("language is required")
    assert run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="py", code="", ctx=DummyContext()))["detail"].startswith("code is required")
    assert run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="py", code="   ", ctx=DummyContext()))["detail"].startswith("code is required")


def test_qjudge_code_runner_normalizes_language_aliases(monkeypatch):
    captured = {}

    async def fake_django_api(method, path, ctx, *, json_body=None, timeout=30.0):
        captured["json_body"] = json_body
        return {"ok": True}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="c++", code="int main(){}", ctx=DummyContext()))
    assert captured["json_body"]["language"] == "cpp"

    run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="python3", code="print(1)", ctx=DummyContext()))
    assert captured["json_body"]["language"] == "python"


def test_qjudge_code_runner_rejects_unsupported_language():
    result = run(server.qjudge_code_runner(problem_id="44444444-4444-4444-4444-444444444444", language="javascript", code="console.log(1)", ctx=DummyContext()))
    assert result["error"] is True
    assert result["status"] == 400
    assert "Unsupported language for qjudge_code_runner" in result["detail"]


def test_qjudge_coding_problems_rejects_paper_exam_contest(monkeypatch):
    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path == "/api/v1/contests/22222222-2222-2222-2222-222222222222/":
            return contest_detail(contest_id="22222222-2222-2222-2222-222222222222", contest_type="paper_exam")
        raise AssertionError("Should stop before coding endpoint call")

    monkeypatch.setattr(server, "django_api", fake_django_api)

    result = run(server.qjudge_coding_problems("create", DummyContext(), contest_id="22222222-2222-2222-2222-222222222222", title="A+B"))

    assert result == {
        "error": True,
        "detail": "qjudge_coding_problems only supports coding contests. This contest is paper_exam. Use qjudge_exam instead.",
        "status": 400,
    }


# ---------------------------------------------------------------------------
# Newline normalisation helpers
# ---------------------------------------------------------------------------

def test_normalize_newlines_converts_literal_backslash_n():
    assert server._normalize_newlines("line1\\nline2\\n") == "line1\nline2\n"


def test_normalize_newlines_preserves_real_newlines():
    assert server._normalize_newlines("line1\nline2\n") == "line1\nline2\n"


def test_normalize_newlines_keeps_escapes_in_multiline_text():
    text = 'printf("\\n");\nreturn 0;'
    assert server._normalize_newlines(text) == text


def test_normalize_body_text_covers_test_cases_and_coding_text():
    body = {
        "prompt": "hello\\nworld",
        "description": "a\\nb",
        "hint": "h\\ni",
        "test_cases": [{"input_data": "1\\n", "output_data": "2\\n"}],
    }
    server._normalize_body_text(body)
    assert body["prompt"] == "hello\nworld"
    assert body["description"] == "a\nb"
    assert body["hint"] == "h\ni"
    assert body["test_cases"][0] == {"input_data": "1\n", "output_data": "2\n"}


def test_build_exam_question_body_normalizes_prompt():
    body = server._build_exam_question_body(prompt="line1\\nline2", question_type="single_choice")
    assert body["prompt"] == "line1\nline2"


def test_auth_settings_configured():
    """Verify MCP server has auth settings for OAuth discovery."""
    assert isinstance(server.mcp._token_verifier, server.QJudgeTokenVerifier)


def test_qjudge_verifier_fetches_jwks_with_the_backend_transport_headers(monkeypatch):
    created = {}

    class RecordingJwksClient:
        def __init__(self, url, *, headers=None):
            created["url"] = url
            created["headers"] = headers

    monkeypatch.setattr(server, "PyJWKClient", RecordingJwksClient)

    server.QJudgeTokenVerifier()

    assert created == {
        "url": server.OAUTH_JWKS_URL,
        "headers": {"X-Forwarded-Proto": server.DJANGO_FORWARDED_PROTO},
    }


@pytest.mark.parametrize(("issuer", "configured", "accepted"), [
    ("https://issuer.test", "https://issuer.test", True),
    ("https://edu.q-judge.com", "https://edu.q-judge.com", True),
    ("https://q-judge.com", "https://edu.q-judge.com", False),
])
def test_qjudge_verifier_checks_the_jwt_issuer_without_remote_call(issuer, configured, accepted):
    private_key = Ed25519PrivateKey.generate()
    token = jwt.encode(
        {
            "iss": issuer,
            "sub": "teacher-42",
            "aud": "qjudge-mcp",
            "scope": "mcp",
            "iat": 1_700_000_000,
            "nbf": 1_700_000_000,
            "exp": 1_900_000_000,
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "qjudge-ai-ed25519-v1"},
    )

    verifier = server.QJudgeTokenVerifier(
        issuer=configured,
        jwks_client=StaticJwksClient(private_key.public_key()),
        opaque_fallback=FailingFallback(),
    )
    access_token = run(verifier.verify_token(token))

    if not accepted:
        assert access_token is None
        return
    assert access_token is not None
    assert access_token.token == token
    assert access_token.client_id == "teacher-42"
    assert access_token.scopes == ["mcp"]


def test_qjudge_verifier_rejects_wrong_local_jwt_without_opaque_fallback():
    private_key = Ed25519PrivateKey.generate()
    token = jwt.encode(
        {
            "iss": "https://issuer.test",
            "sub": "teacher-42",
            "aud": "ai-service",
            "scope": "ai:chat",
            "iat": 1_700_000_000,
            "nbf": 1_700_000_000,
            "exp": 1_900_000_000,
        },
        private_key,
        algorithm="EdDSA",
        headers={"kid": "qjudge-ai-ed25519-v1"},
    )
    fallback = RecordingFallback()
    verifier = server.QJudgeTokenVerifier(
        issuer="https://issuer.test",
        jwks_client=StaticJwksClient(private_key.public_key()),
        opaque_fallback=fallback,
    )

    assert run(verifier.verify_token(token)) is None
    assert fallback.tokens == []


def test_qjudge_verifier_preserves_opaque_fallback():
    fallback = RecordingFallback(
        server.AccessToken(token="opaque", client_id="qjudge", scopes=["mcp"])
    )
    verifier = server.QJudgeTokenVerifier(
        issuer="https://issuer.test",
        jwks_client=StaticJwksClient(None),
        opaque_fallback=fallback,
    )

    access_token = run(verifier.verify_token("opaque"))

    assert access_token is not None
    assert fallback.tokens == ["opaque"]


# ============================================================
# Auth chain edge cases
# ============================================================


@pytest.mark.parametrize("status", [403, 429, 500, 503])
def test_verify_token_leaves_non_401_answers_to_the_api_call(monkeypatch, status):
    calls = []
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(FakeResponse(status), calls, timeout=timeout),
    )
    verifier = server.DjangoTokenVerifier()

    async def verify_twice():
        return await verifier.verify_token("token"), await verifier.verify_token("token")

    assert all(token is not None for token in run(verify_twice()))
    assert len(calls) == 2


@pytest.mark.parametrize("error", [server.httpx.ConnectError, server.httpx.ReadTimeout])
def test_verify_token_does_not_call_an_outage_a_bad_token(monkeypatch, error):
    class FailingClient:
        async def get(self, url, **kwargs):
            raise error("unavailable")

    monkeypatch.setattr(django_client.httpx, "AsyncClient", lambda timeout: FailingClient())

    assert run(server.DjangoTokenVerifier().verify_token("some-token")) is not None


def test_django_api_omits_auth_when_no_authorization_header(monkeypatch):
    calls = []
    response = FakeResponse(200, payload={"ok": True})
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )

    ctx = DummyContext(headers={})  # no authorization header
    run(server.django_api("GET", "/api/v1/test/", ctx))

    assert len(calls) == 1
    sent_headers = calls[0]["headers"]
    assert "Authorization" not in sent_headers
    assert "X-Forwarded-Proto" in sent_headers


def test_django_api_omits_auth_when_request_is_none(monkeypatch):
    """When ctx.request_context.request is None, django_api should not crash."""
    calls = []
    response = FakeResponse(200, payload={"ok": True})
    monkeypatch.setattr(
        server.httpx, "AsyncClient",
        lambda timeout: FakeAsyncClient(response, calls, timeout=timeout),
    )

    ctx = DummyContext()
    ctx.request_context.request = None  # simulate missing transport request
    result = run(server.django_api("GET", "/api/v1/test/", ctx))

    assert result == {"ok": True}
    assert "Authorization" not in calls[0]["headers"]


def test_protected_resource_metadata_advertises_only_mcp_scope():
    from starlette.testclient import TestClient

    app = server.create_app()
    metadata_path = next(
        route.path
        for route in app.routes
        if route.path.startswith("/.well-known/oauth-protected-resource")
    )
    response = TestClient(app).get(metadata_path)

    assert response.status_code == 200
    assert response.json()["scopes_supported"] == ["mcp"]


@pytest.mark.parametrize("path", ["/", "/mcp"])
def test_http_tool_endpoints_require_bearer_authentication(path):
    from starlette.testclient import TestClient

    with TestClient(server.create_app()) as client:
        response = client.post(path, json={
            "jsonrpc": "2.0", "id": 1, "method": "tools/list",
        })

    assert response.status_code == 401
    assert "Bearer" in response.headers["www-authenticate"]


@pytest.mark.parametrize("audience, expected_status", [("qjudge-mcp", 200), ("ai-service", 401)])
@pytest.mark.parametrize("path", ["/", "/mcp"])
def test_http_endpoints_validate_jwt_audience_even_with_valid_mcp_scope(
    monkeypatch, audience, expected_status, path,
):
    from starlette.testclient import TestClient

    private_key = Ed25519PrivateKey.generate()
    token = jwt.encode(
        {
            "iss": "https://issuer.test", "sub": "teacher-42", "aud": audience,
            "scope": "mcp", "iat": 1_700_000_000, "exp": 1_900_000_000,
        },
        private_key, algorithm="EdDSA", headers={"kid": "qjudge-ai-ed25519-v1"},
    )
    verifier = server.QJudgeTokenVerifier(
        issuer="https://issuer.test",
        jwks_client=StaticJwksClient(private_key.public_key()),
        opaque_fallback=FailingFallback(),
    )
    monkeypatch.setattr(server.mcp, "_token_verifier", verifier)

    with TestClient(server.create_app()) as client:
        response = client.post(
            path,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json, text/event-stream"},
            json={
                "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25", "capabilities": {},
                    "clientInfo": {"name": "test", "version": "1"},
                },
            },
        )

    assert response.status_code == expected_status


def test_mcp_client_round_trip_preserves_tool_schemas_and_json_envelopes(monkeypatch):
    from mcp.client import Client

    async def fake_django_api(method, path, ctx, **kwargs):
        return {"data": [{"uuid": "classroom-1", "name": "Algorithms"}], "meta": {"pagination": {"count": 1, "next": None, "previous": None}}}

    monkeypatch.setattr(server, "django_api", fake_django_api)

    async def exercise_protocol():
        async with Client(server.mcp) as client:
            tools = await client.list_tools()
            result = await client.call_tool("qjudge_browse", {"action": "list_classrooms"})
        return tools, result

    tools, result = run(exercise_protocol())

    assert {tool.name for tool in tools.tools} == {
        "qjudge_browse", "qjudge_contest_manager", "qjudge_exam", "qjudge_grading",
        "qjudge_coding_problems", "qjudge_code_runner", "qjudge_appeals",
        "qjudge_results",
    }
    browse = next(tool for tool in tools.tools if tool.name == "qjudge_browse")
    assert "list_classrooms" in browse.input_schema["properties"]["action"]["enum"]
    assert result.is_error is False
    assert json.loads(result.content[0].text) == {
        "count": 1, "items": [{
            "classroom_id": "classroom-1", "name": "Algorithms",
            "description": None, "current_user_role": None,
        }],
    }


@pytest.mark.parametrize("action", ["create", "update"])
def test_exam_tool_validation_allows_numeric_string_lists(monkeypatch, action):
    bodies = []

    async def fake_django_api(method, path, ctx, *, json_body=None):
        if path.endswith("/contests/11111111-1111-1111-1111-111111111111/"):
            return contest_detail()
        if method == "GET":
            return {"question_type": "multiple_choice", "options": ["a", "b", "c"]}
        bodies.append(json_body)
        return {"id": "eq-new"}

    monkeypatch.setattr(server, "django_api", fake_django_api)
    run(server.mcp._tool_manager.call_tool("qjudge_exam", {
        "action": action,
        "contest_id": "11111111-1111-1111-1111-111111111111",
        "question_id": "eq-1",
        "question_type": "multiple_choice",
        "prompt": "Pick",
        "options": ["a", "b", "c"],
        "correct_answer": ["0", "2"],
    }, context=DummyContext()))
    assert bodies[-1]["correct_answer"] == [0, 2]


@pytest.mark.parametrize("answer", [True, [True], ["0", False]])
def test_exam_tool_validation_rejects_boolean_answers(answer):
    from mcp.server.mcpserver.exceptions import ToolError
    with pytest.raises(ToolError):
        run(server.mcp._tool_manager.call_tool("qjudge_exam", {
            "action": "create",
            "contest_id": "11111111-1111-1111-1111-111111111111",
            "question_type": "multiple_choice",
            "prompt": "Pick",
            "options": ["a", "b", "c"],
            "correct_answer": answer,
        }, context=DummyContext()))


def test_classroom_browse_unwraps_envelope_and_follows_pages(monkeypatch):
    def handler(request):
        second = request.url.params.get('page') == '2'
        return httpx.Response(200, json={
            'data': [{'uuid': 'room-2' if second else 'room-1', 'name': 'Class'}],
            'meta': {'pagination': {'count': 2, 'next': None if second else '/?page=2', 'previous': None}},
        })
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(django_client, '_http_client', lambda: client)
    result = run(server.qjudge_browse('list_classrooms', DummyContext()))
    assert result['count'] == 2
    assert [row['classroom_id'] for row in result['items']] == ['room-1', 'room-2']


@pytest.mark.parametrize('payload', [[], {"results": []}, {"data": []}, {"data": [], "meta": {}},
    {"data": [], "meta": {"pagination": {"count": "oops", "next": None, "previous": []}}},
    {"data": [], "meta": {"pagination": {"count": -1, "next": None, "previous": None}}},
    {"data": [], "meta": {"pagination": {"count": True, "next": None, "previous": None}}},
])
def test_classroom_browse_reports_malformed_contract_instead_of_empty_results(monkeypatch, payload):
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=payload)))
    monkeypatch.setattr(django_client, '_http_client', lambda: client)
    result = run(server.qjudge_browse('list_classrooms', DummyContext()))
    assert result['error'] is True
    assert 'contract' in result['detail'].lower()


def test_classroom_detail_and_contest_creation_keep_tool_payloads(monkeypatch):
    room_id = '11111111-1111-1111-1111-111111111111'
    writes = []
    def handler(request):
        if request.method == 'POST':
            writes.append(request)
            return httpx.Response(201, json={'data': {'contest_id': 'exam-1'}, 'meta': {}})
        return httpx.Response(200, json={'data': {'uuid': room_id, 'name': 'Class'}, 'meta': {}})
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(django_client, '_http_client', lambda: client)
    assert run(server.qjudge_browse('get_classroom', DummyContext(), classroom_id=room_id))['classroom_id'] == room_id
    created = run(server.qjudge_contest_manager('create', DummyContext(), classroom_id=room_id, name='Exam', contest_type='paper_exam'))
    assert created == {'contest_id': 'exam-1'}
    assert len(writes) == 1


@pytest.mark.parametrize('status,payload', [
    (200, {'success': False, 'error': {'code': 'LEGACY', 'message': 'legacy'}}),
    (403, {'success': False, 'error': {'code': 'LEGACY', 'message': 'legacy'}}),
    (403, {'errors': [{'code': 'denied', 'message': 'Denied'}], 'meta': {}}),
])
def test_classroom_rejects_legacy_and_malformed_error_bodies(monkeypatch, status, payload):
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(status, json=payload)))
    monkeypatch.setattr(django_client, '_http_client', lambda: client)
    result = run(server.qjudge_browse('list_classrooms', DummyContext()))
    assert result['error'] is True
    assert result['status'] == 502
    assert 'contract' in result['detail'].lower()


def test_classroom_preserves_canonical_error_status_and_transport_failure(monkeypatch):
    payload = {'errors': [{'code': 'permission_denied', 'message': 'Denied', 'field': None, 'details': {}}], 'meta': {}}
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(403, json=payload)))
    monkeypatch.setattr(django_client, '_http_client', lambda: client)
    result = run(server.qjudge_browse('list_classrooms', DummyContext()))
    assert result['status'] == 403
    assert result['errors'] == payload['errors']
    def disconnected(request):
        raise httpx.ConnectError('offline', request=request)
    client = httpx.AsyncClient(transport=httpx.MockTransport(disconnected))
    result = run(server.qjudge_browse('list_classrooms', DummyContext()))
    assert result['error'] is True and result['status'] == 502
    assert 'request failed' in result['detail']
