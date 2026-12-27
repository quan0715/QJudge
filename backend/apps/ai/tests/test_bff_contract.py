from __future__ import annotations

import json
import base64
from collections import deque
from types import SimpleNamespace

import httpx
import pytest
from rest_framework.test import APIClient

from apps.ai.services.ai_service_client import AIServiceClient


SESSION_ID = "11111111-1111-1111-1111-111111111111"
RUN_ID = "22222222-2222-2222-2222-222222222222"
ARTIFACT_ID = "33333333-3333-3333-3333-333333333333"


class ChunkStream(httpx.SyncByteStream):
    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = chunks

    def __iter__(self):
        yield from self._chunks


class AITransport:
    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self._responses: deque[tuple[int, object, dict[str, str]]] = deque()
        self.client = AIServiceClient(transport=httpx.MockTransport(self._handle))

    def respond_json(
        self,
        status_code: int,
        payload: object,
        *,
        headers: dict[str, str] | None = None,
    ) -> None:
        self._responses.append((status_code, payload, headers or {}))

    def respond_stream(
        self,
        status_code: int,
        chunks: list[bytes],
        *,
        headers: dict[str, str] | None = None,
    ) -> None:
        self._responses.append((status_code, chunks, headers or {}))

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        status_code, payload, headers = self._responses.popleft()
        if isinstance(payload, list):
            return httpx.Response(
                status_code,
                stream=ChunkStream(payload),
                headers=headers,
            )
        return httpx.Response(status_code, json=payload, headers=headers)


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def teacher():
    return SimpleNamespace(pk=17, id=17, is_authenticated=True, is_staff=False, is_superuser=False, role="teacher")


@pytest.fixture
def student():
    return SimpleNamespace(pk=18, id=18, is_authenticated=True, is_staff=False, is_superuser=False, role="student")


@pytest.fixture
def ai_transport(monkeypatch) -> AITransport:
    transport = AITransport()
    monkeypatch.setattr(
        "apps.ai.services.ai_service_client.issue_resource_token",
        lambda user, audience, scopes, lifetime_seconds: (
            f"signed-{user.pk}-{audience}-{','.join(sorted(scopes))}-{lifetime_seconds}"
        ),
    )
    monkeypatch.setattr("apps.ai.views.get_ai_service_client", lambda: transport.client)
    monkeypatch.setattr(
        "apps.ai.artifact_views.get_ai_service_client", lambda: transport.client
    )
    return transport


def _run_payload(status: str = "queued") -> dict[str, object]:
    return {
        "run_id": RUN_ID,
        "session_id": SESSION_ID,
        "status": status,
        "kind": "chat",
        "model_id": "deepseek-flash",
        "last_sequence": 0,
        "cancel_requested": False,
        "error_code": None,
        "error_message": None,
        "pause_payload": {},
        "input_tokens": 0,
        "output_tokens": 0,
    }


def test_create_run_maps_path_token_body_and_idempotency(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(202, _run_payload())
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/sessions/{SESSION_ID}/runs/",
        {"content": "hello", "model_id": "deepseek-flash"},
        format="json",
        HTTP_IDEMPOTENCY_KEY="message-1",
        HTTP_X_REQUEST_ID="request-1",
        HTTP_TRACEPARENT="00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01",
    )

    upstream = ai_transport.requests[0]
    assert upstream.url.path == f"/v1/sessions/{SESSION_ID}/runs"
    assert upstream.headers["authorization"] == (
        "Bearer signed-17-ai-service-ai:chat-300"
    )
    assert upstream.headers["idempotency-key"] == "message-1"
    assert upstream.headers["x-request-id"] == "request-1"
    assert upstream.headers["traceparent"].startswith("00-aaaa")
    assert json.loads(upstream.content) == {
        "message": "hello",
        "model_id": "deepseek-flash",
    }
    assert response.status_code == 202
    assert response.json()["run_id"] == RUN_ID
    assert response.json()["last_sequence"] == 0


def test_create_run_without_model_forwards_null(api_client, teacher, ai_transport) -> None:
    ai_transport.respond_json(202, _run_payload())
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/sessions/{SESSION_ID}/runs/",
        {"content": "hello"},
        format="json",
    )

    assert response.status_code == 202
    assert json.loads(ai_transport.requests[0].content) == {
        "message": "hello",
        "model_id": None,
    }


def test_create_run_forwards_page_context(api_client, teacher, ai_transport) -> None:
    ai_transport.respond_json(202, _run_payload())
    api_client.force_authenticate(teacher)
    page_context = {
        "path": "/classrooms/1/contest/2/admin",
        "segments": [
            {"type": "contest", "label": "期中考", "ids": {"contest_id": "2"}}
        ],
    }

    response = api_client.post(
        f"/api/v1/ai/sessions/{SESSION_ID}/runs/",
        {"content": "hello", "page_context": page_context},
        format="json",
    )

    assert response.status_code == 202
    assert json.loads(ai_transport.requests[0].content) == {
        "message": "hello",
        "model_id": None,
        "page_context": page_context,
    }


def test_task_manifest_context_is_forwarded_without_django_state(
    api_client, teacher, ai_transport
) -> None:
    created_at = "2026-08-05T03:04:05Z"
    updated_at = "2026-08-06T03:04:05Z"
    manifest = {
        "schema_version": 1,
        "task_type": "grading.question",
        "context": {"contest_id": "contest-1", "question_id": "question-1"},
        "prompt": "Grade this question",
    }
    ai_transport.respond_json(
        200,
        {
            "session_id": SESSION_ID,
            "title": "New chat",
            "context": {"course_id": "course-1", "task_manifest": manifest},
            "created_at": created_at,
            "updated_at": updated_at,
            "message_count": 4,
        },
    )
    api_client.force_authenticate(teacher)

    response = api_client.patch(
        f"/api/v1/ai/sessions/{SESSION_ID}/",
        {"context": {"task_manifest": manifest}},
        format="json",
    )

    assert response.status_code == 200
    upstream = ai_transport.requests[0]
    assert upstream.url.path == f"/v1/sessions/{SESSION_ID}"
    assert json.loads(upstream.content) == {
        "context": {"task_manifest": manifest},
        "context_mode": "merge",
    }
    assert response.json()["context"]["task_manifest"] == manifest
    assert response.json()["created_at"] == created_at
    assert response.json()["updated_at"] == updated_at
    assert response.json()["message_count"] == 4


def test_session_list_preserves_ai_owned_timestamps_and_message_count(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(
        200,
        {
            "count": 1,
            "next": None,
            "previous": None,
            "results": [
                {
                    "session_id": SESSION_ID,
                    "title": "Newest",
                    "context": {},
                    "created_at": "2026-08-05T01:02:03Z",
                    "updated_at": "2026-08-06T04:05:06Z",
                    "message_count": 11,
                }
            ],
        },
    )
    api_client.force_authenticate(teacher)

    response = api_client.get("/api/v1/ai/sessions/")

    assert response.json()["results"][0]["created_at"] == "2026-08-05T01:02:03Z"
    assert response.json()["results"][0]["updated_at"] == "2026-08-06T04:05:06Z"
    assert response.json()["results"][0]["message_count"] == 11


def test_session_create_preserves_ai_owned_summary_fields(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(
        201,
        {
            "session_id": SESSION_ID,
            "title": "New chat",
            "context": {"course_id": "course-1"},
            "created_at": "2026-08-05T01:02:03Z",
            "updated_at": "2026-08-05T01:02:03Z",
            "message_count": 0,
        },
    )
    api_client.force_authenticate(teacher)

    created = api_client.post(
        "/api/v1/ai/sessions/",
        {"context": {"course_id": "course-1"}},
        format="json",
    )

    assert created.status_code == 201
    assert created.json()["created_at"] == "2026-08-05T01:02:03Z"
    assert created.json()["message_count"] == 0


def _agent_session_payload() -> dict[str, object]:
    return {
        "session_id": SESSION_ID,
        "created_at": "2026-08-05T00:00:00Z",
        "updated_at": "2026-08-05T00:00:00Z",
        "messages": [],
        "active_run": None,
    }


@pytest.mark.parametrize(
    ("method", "gateway_path", "upstream_path", "upstream_status", "payload"),
    [
        (
            "get",
            "/api/v1/ai/sessions/",
            "/v1/sessions",
            200,
            {"count": 0, "next": None, "previous": None, "results": []},
        ),
        (
            "post",
            "/api/v1/ai/sessions/new_session/",
            "/v1/sessions",
            201,
            {
                "session_id": SESSION_ID,
                "title": "New chat",
                "context": {},
                "created_at": "2026-08-05T00:00:00Z",
                "updated_at": "2026-08-05T00:00:00Z",
                "message_count": 0,
            },
        ),
        (
            "get",
            f"/api/v1/ai/sessions/{SESSION_ID}/",
            f"/v1/sessions/{SESSION_ID}",
            200,
            {
                "session_id": SESSION_ID,
                "title": "Chat",
                "context": {},
                "created_at": "2026-08-05T00:00:00Z",
                "updated_at": "2026-08-05T00:00:00Z",
                "message_count": 0,
                "messages": [],
            },
        ),
        (
            "post",
            f"/api/v1/ai/sessions/{SESSION_ID}/rename/",
            f"/v1/sessions/{SESSION_ID}",
            200,
            {
                "session_id": SESSION_ID,
                "title": "Renamed",
                "context": {},
                "created_at": "2026-08-05T00:00:00Z",
                "updated_at": "2026-08-05T01:00:00Z",
                "message_count": 0,
            },
        ),
        (
            "delete",
            f"/api/v1/ai/sessions/{SESSION_ID}/",
            f"/v1/sessions/{SESSION_ID}",
            204,
            None,
        ),
        (
            "get",
            "/api/v1/ai/runs/?status=active",
            "/v1/runs",
            200,
            {"count": 0, "next": None, "previous": None, "results": []},
        ),
        (
            "get",
            f"/api/v1/ai/runs/{RUN_ID}/",
            f"/v1/runs/{RUN_ID}",
            200,
            _run_payload(),
        ),
        (
            "post",
            f"/api/v1/ai/runs/{RUN_ID}/cancel/",
            f"/v1/runs/{RUN_ID}/cancel",
            200,
            _run_payload("cancelled"),
        ),
        (
            "post",
            f"/api/v1/ai/runs/{RUN_ID}/approval/",
            f"/v1/runs/{RUN_ID}/approve",
            200,
            _run_payload("running"),
        ),
        (
            "post",
            f"/api/v1/ai/runs/{RUN_ID}/answer/",
            f"/v1/runs/{RUN_ID}/answer",
            200,
            _run_payload("running"),
        ),
        ("get", "/api/v1/ai/models/", "/v1/models", 200, {"models": []}),
        (
            "post",
            "/api/v1/ai/agent-session/",
            "/v1/agent-session",
            200,
            _agent_session_payload(),
        ),
        (
            "post",
            "/api/v1/ai/agent-session/restart/",
            "/v1/agent-session/restart",
            200,
            _agent_session_payload(),
        ),
        (
            "get",
            "/api/v1/ai/agent-session/messages/?before=5",
            "/v1/agent-session/messages",
            200,
            {"messages": []},
        ),
    ],
)
def test_routes_delegate_to_ai_service(
    api_client,
    teacher,
    ai_transport,
    method,
    gateway_path,
    upstream_path,
    upstream_status,
    payload,
) -> None:
    ai_transport.respond_json(upstream_status, payload)
    api_client.force_authenticate(teacher)
    body = None
    if gateway_path.endswith("rename/"):
        body = {"title": "Renamed"}
    elif gateway_path.endswith("approval/"):
        body = {"decision": "approve"}
    elif gateway_path.endswith("answer/"):
        body = {"answer": "yes"}

    response = getattr(api_client, method)(gateway_path, body, format="json")

    expected_status = upstream_status
    assert response.status_code == expected_status
    assert ai_transport.requests[0].url.path == upstream_path


@pytest.mark.parametrize("before", [1, 2147483647])
def test_message_cursor_is_forwarded(api_client, teacher, ai_transport, before) -> None:
    ai_transport.respond_json(200, {"messages": []})
    api_client.force_authenticate(teacher)

    response = api_client.get(f"/api/v1/ai/agent-session/messages/?before={before}")

    assert response.status_code == 200
    upstream = ai_transport.requests[0]
    assert upstream.method == "GET"
    assert dict(upstream.url.params) == {"before": str(before)}


@pytest.mark.parametrize(
    "query", ["", "?before=", "?before=abc", "?before=0", "?before=2147483648"]
)
def test_message_cursor_must_be_a_bounded_integer(
    api_client, teacher, ai_transport, query
) -> None:
    api_client.force_authenticate(teacher)

    response = api_client.get(f"/api/v1/ai/agent-session/messages/{query}")

    assert response.status_code == 400
    assert ai_transport.requests == []


def test_legacy_decision_is_forwarded_unchanged(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(200, _run_payload("running"))
    api_client.force_authenticate(teacher)

    api_client.post(
        f"/api/v1/ai/runs/{RUN_ID}/approval/", {"decision": "reject"}, format="json"
    )

    assert json.loads(ai_transport.requests[0].content) == {"decision": "reject"}


def test_decisions_are_forwarded_unchanged(api_client, teacher, ai_transport) -> None:
    body = {
        "decisions": [
            {"type": "approve"},
            {"type": "reject", "message": "  harder, please  "},
            {"type": "edit", "args": {"items": [{"title": "", "score": None}]}},
        ],
        "pause_sequence": 7,
    }
    ai_transport.respond_json(200, _run_payload("running"))
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/runs/{RUN_ID}/approval/", body, format="json"
    )

    assert response.status_code == 200
    assert ai_transport.requests[0].url.path == f"/v1/runs/{RUN_ID}/approve"
    assert json.loads(ai_transport.requests[0].content) == body


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"decisions": [], "pause_sequence": 1},
        {
            "decision": "approve",
            "decisions": [{"type": "approve"}],
            "pause_sequence": 1,
        },
        {"decisions": [{"type": "approve"}]},
        {"decisions": [{"type": "approve"}], "pause_sequence": 0},
        {"decisions": [{"type": "approve"}], "pause_sequence": None},
        {"decision": "approve", "pause_sequence": 1},
        {"decisions": ["approve"], "pause_sequence": 1},
        {"pause_sequence": 1},
    ],
)
def test_approval_needs_exactly_one_form(
    api_client, teacher, ai_transport, body
) -> None:
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/runs/{RUN_ID}/approval/", body, format="json"
    )

    assert response.status_code == 400
    assert ai_transport.requests == []


def test_stale_pause_conflict_reaches_the_client(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(
        409,
        {
            "error": {
                "code": "RUN_STATE_CONFLICT",
                "message": "Run state changed.",
                "retryable": False,
                "request_id": "upstream-request",
            }
        },
    )
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/runs/{RUN_ID}/approval/",
        {"decisions": [{"type": "approve"}], "pause_sequence": 3},
        format="json",
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "RUN_STATE_CONFLICT"


def test_upstream_error_preserves_safe_contract_fields(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(
        503,
        {
            "error": {
                "code": "MCP_UNAVAILABLE",
                "message": "AI tools are unavailable.",
                "retryable": True,
                "request_id": "upstream-request",
                "secret": "must-not-pass",
            }
        },
    )
    api_client.force_authenticate(teacher)

    response = api_client.post(f"/api/v1/ai/runs/{RUN_ID}/cancel/", {}, format="json")

    assert response.status_code == 503
    assert response.json() == {
        "success": False,
        "error": {
            "code": "MCP_UNAVAILABLE",
            "message": "AI tools are unavailable.",
            "retryable": True,
            "request_id": "upstream-request",
        },
    }


@pytest.mark.parametrize(
    "gateway_path",
    [
        f"/api/v1/ai/sessions/{SESSION_ID}/",
        f"/api/v1/ai/artifacts/{ARTIFACT_ID}/content/",
        f"/api/v1/ai/runs/{RUN_ID}/events/",
    ],
)
def test_upstream_401_is_reported_as_bad_gateway(
    api_client, teacher, ai_transport, gateway_path
) -> None:
    # The AI Service rejected the token Django signed; the user's own session
    # is fine, so the browser must not see a 401 and log the user out.
    ai_transport.respond_json(
        401,
        {"error": {"code": "UNAUTHORIZED", "message": "Invalid token.", "retryable": False}},
    )
    api_client.force_authenticate(teacher)

    response = api_client.get(gateway_path)

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "UNAUTHORIZED"
    assert response.json()["error"]["retryable"] is False


def test_upstream_403_still_passes_through(api_client, teacher, ai_transport) -> None:
    ai_transport.respond_json(
        403,
        {"error": {"code": "FORBIDDEN", "message": "Not your session.", "retryable": False}},
    )
    api_client.force_authenticate(teacher)

    response = api_client.get(f"/api/v1/ai/sessions/{SESSION_ID}/")

    assert response.status_code == 403


def test_transport_failure_returns_stable_unavailable_error(
    api_client, teacher, monkeypatch
) -> None:
    attempts = 0

    def fail(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        raise httpx.ConnectError("contains-secret-host", request=_request)

    client = AIServiceClient(transport=httpx.MockTransport(fail))
    monkeypatch.setattr("apps.ai.views.get_ai_service_client", lambda: client)
    monkeypatch.setattr(
        "apps.ai.services.ai_service_client.issue_resource_token",
        lambda *args, **kwargs: "signed-token",
    )
    api_client.force_authenticate(teacher)

    response = api_client.post(
        f"/api/v1/ai/runs/{RUN_ID}/cancel/",
        {},
        format="json",
        HTTP_X_REQUEST_ID="request-2",
    )

    assert response.status_code == 503
    assert response.json() == {
        "success": False,
        "error": {
            "code": "AI_SERVICE_UNAVAILABLE",
            "message": "AI Service is temporarily unavailable.",
            "retryable": True,
            "request_id": "request-2",
        },
    }
    assert attempts == 1




def _artifact_payload() -> dict[str, object]:
    return {
        "artifact_id": ARTIFACT_ID,
        "session_id": SESSION_ID,
        "produced_by_run_id": None,
        "step": "user_upload",
        "filename": "notes.md",
        "content_type": "text/markdown",
        "size_bytes": 5,
        "checksum": "sha256:abc",
        "metadata": {"source": "composer_upload"},
        "created_at": "2026-08-05T00:00:00Z",
        "updated_at": "2026-08-05T00:00:00Z",
    }


def test_artifact_list_maps_canonical_metadata(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_json(
        200,
        {"count": 1, "next": None, "previous": None, "results": [_artifact_payload()]},
    )
    api_client.force_authenticate(teacher)

    response = api_client.get(
        f"/api/v1/ai/artifacts/?session_id={SESSION_ID}&step=user_upload"
    )

    upstream = ai_transport.requests[0]
    assert upstream.url.path == "/v1/artifacts"
    assert dict(upstream.url.params) == {
        "session_id": SESSION_ID,
        "step": "user_upload",
    }
    assert response.json()["results"][0]["artifact_id"] == ARTIFACT_ID
    assert "object_key" not in response.json()["results"][0]


def test_artifact_upload_converts_multipart_to_canonical_content(
    api_client, teacher, ai_transport
) -> None:
    from django.core.files.uploadedfile import SimpleUploadedFile

    ai_transport.respond_json(201, _artifact_payload())
    api_client.force_authenticate(teacher)

    response = api_client.post(
        "/api/v1/ai/artifacts/upload/",
        {
            "session_id": SESSION_ID,
            "step": "user_upload",
            "file": SimpleUploadedFile(
                "notes.md", b"hello", content_type="text/markdown"
            ),
        },
        format="multipart",
    )

    upstream = ai_transport.requests[0]
    assert upstream.url.path == "/v1/artifacts"
    assert json.loads(upstream.content) == {
        "session_id": SESSION_ID,
        "produced_by_run_id": None,
        "step": "user_upload",
        "filename": "notes.md",
        "content_type": "text/markdown",
        "content_base64": base64.b64encode(b"hello").decode("ascii"),
        "metadata": {
            "artifact_type": "user_upload",
            "source": "composer_upload",
        },
    }
    assert response.status_code == 201
    assert response.json()["artifact_id"] == ARTIFACT_ID


def test_artifact_upload_normalizes_client_mime_from_supported_extension(
    api_client, teacher, ai_transport
) -> None:
    from django.core.files.uploadedfile import SimpleUploadedFile

    ai_transport.respond_json(201, _artifact_payload())
    api_client.force_authenticate(teacher)

    response = api_client.post(
        "/api/v1/ai/artifacts/upload/",
        {
            "session_id": SESSION_ID,
            "file": SimpleUploadedFile("notes.md", b"hello", content_type="text/html"),
        },
        format="multipart",
    )

    assert response.status_code == 201
    assert (
        json.loads(ai_transport.requests[0].content)["content_type"] == "text/markdown"
    )


def test_artifact_content_and_download_preserve_content_and_download(
    api_client, teacher, ai_transport
) -> None:
    ai_transport.respond_stream(
        200,
        [b"hello"],
        headers={
            "Content-Type": "application/octet-stream",
            "Content-Disposition": "attachment; filename=notes.md",
            "X-Content-Type-Options": "nosniff",
        },
    )
    ai_transport.respond_json(
        307,
        {},
        headers={"Location": "https://objects.example/artifact?signature=safe"},
    )
    api_client.force_authenticate(teacher)

    content = api_client.get(f"/api/v1/ai/artifacts/{ARTIFACT_ID}/content/")
    download = api_client.get(f"/api/v1/ai/artifacts/{ARTIFACT_ID}/download/")

    assert content.content == b"hello"
    assert content["Content-Disposition"] == "attachment; filename=notes.md"
    assert download.status_code == 200
    assert download.json()["url"] == "https://objects.example/artifact?signature=safe"
    assert ai_transport.requests[0].url.path == f"/v1/artifacts/{ARTIFACT_ID}/content"
    assert ai_transport.requests[1].url.path == f"/v1/artifacts/{ARTIFACT_ID}/download"


def test_work_list_cannot_be_used_to_dispatch_a_task(api_client, teacher, ai_transport):
    api_client.force_authenticate(teacher)
    result = api_client.post("/api/v1/ai/agent-session/tasks/", {
        "kind": "revise", "instruction": "調整第二題", "request_id": "task-1"
    }, format="json")
    assert result.status_code == 405
    assert not ai_transport.requests


@pytest.mark.parametrize("method,suffix,body", [
    ("get", "access", None),
    ("get", "tasks", None),
    ("get", f"tasks/{SESSION_ID}", None),
    ("get", f"tasks/{SESSION_ID}/messages", None),
    ("post", f"tasks/{SESSION_ID}/retry", {"request_id": "retry-1"}),
    ("get", "preferences", None),
    ("patch", "preferences", {"instructions": "使用繁體中文"}),
])
def test_agent_work_routes(api_client, teacher, student, ai_transport, method, suffix, body):
    path = f"/api/v1/ai/agent-session/{suffix}/"
    if suffix.endswith("messages"):
        path += "?before=5"
    send = getattr(api_client, method)
    api_client.force_authenticate(student)
    assert send(path, body, format="json").status_code == 403
    assert not ai_transport.requests
    api_client.force_authenticate(teacher)
    ai_transport.respond_json(200, {"ok": True})
    response = send(path, body, format="json")
    assert response.status_code == 200
    forwarded = ai_transport.requests[0]
    assert forwarded.url.path == f"/v1/agent-session/{suffix}"
    assert forwarded.method == method.upper()
    if body:
        assert json.loads(forwarded.content) == body
    if suffix.endswith("messages"):
        assert forwarded.url.params["before"] == "5"


def test_task_results_cursor_and_question_revision_reach_ai_service(api_client, teacher, ai_transport):
    api_client.force_authenticate(teacher)
    ai_transport.respond_json(200, {"tasks": []})
    since = "2026-12-01T17:34:05.666123+08:00"
    response = api_client.get("/api/v1/ai/agent-session/tasks/", {"results_since": since, "owner": "other"})
    assert response.status_code == 200
    assert dict(ai_transport.requests[0].url.params) == {"results_since": since}
    ai_transport.respond_json(200, {"status": "queued"})
    answer = {"answer": "保留這題", "pause_sequence": 18}
    response = api_client.post(f"/api/v1/ai/runs/{RUN_ID}/answer/", answer, format="json")
    assert response.status_code == 200
    assert json.loads(ai_transport.requests[-1].content) == answer


def test_stream_disconnect_closes_only_after_a_blocked_read_finishes():
    import asyncio
    from threading import Event
    from asgiref.sync import ThreadSensitiveContext
    from apps.ai.views import _as_async_sse_chunks

    reading, release, closed = Event(), Event(), Event()

    def upstream():
        try:
            reading.set()
            if not release.wait(5):
                raise TimeoutError("test failed to release the read")
            yield b"late event"
        finally:
            closed.set()

    async def disconnect():
        async with ThreadSensitiveContext():
            stream = _as_async_sse_chunks(upstream())
            read = asyncio.create_task(anext(stream))
            try:
                assert await asyncio.to_thread(reading.wait, 3)
                read.cancel()
                # Deliver cancellation while the synchronous read is pending.
                await asyncio.sleep(0)
            finally:
                release.set()
            with pytest.raises(asyncio.CancelledError):
                await read
            assert closed.is_set()

    asyncio.run(disconnect())


def test_recovery_identity_and_confirmation_are_forwarded(api_client, teacher, ai_transport):
    api_client.force_authenticate(teacher)
    ai_transport.respond_json(200, {"session_id": SESSION_ID})
    identity = api_client.get("/api/v1/ai/agent-session/identity/")
    assert identity.status_code == 200
    assert ai_transport.requests[-1].url.path == "/v1/agent-session/identity"
    ai_transport.respond_json(200, _agent_session_payload())
    body = {"expected_session_id": SESSION_ID}
    response = api_client.post("/api/v1/ai/agent-session/restart/", body, format="json")
    assert response.status_code == 200
    assert json.loads(ai_transport.requests[-1].content) == body
