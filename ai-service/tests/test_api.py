"""Canonical API smoke, validation, ownership and safe-error coverage."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    current_bearer_token,
    current_principal,
    get_active_run_reader,
    get_agent_session_service,
    get_artifact_service,
    get_event_reader,
    get_model_catalog,
    get_readiness_probe,
    get_run_service,
    get_session_service,
    get_usage_service,
)
from application.approval_decisions import InvalidApprovalDecision
from application.artifacts import ArtifactNotFound
from application.run_service import RunNotFound, StaleApproval
from application.session_service import SessionBusy, SessionNotFound
from config import Settings
from domain.models import (
    AgentSessionDetail,
    Artifact,
    Message,
    Principal,
    Run,
    RunKind,
    RunStatus,
    Session,
    SessionDetail,
    SessionKind,
    UsageSummary,
)
from infrastructure.agent.model_catalog import ModelCatalog
from infrastructure.agent.model_config import parse_model_config
from main import _ReadinessProbe, create_app

OWNER = Principal("https://issuer.test", "teacher-1")
SESSION_ID = UUID("11111111-1111-4111-8111-111111111111")
RUN_ID = UUID("22222222-2222-4222-8222-222222222222")
ARTIFACT_ID = UUID("33333333-3333-4333-8333-333333333333")


class FakeSessionService:
    def __init__(self) -> None:
        timestamp = datetime(2026, 8, 6, tzinfo=UTC)
        self.timestamp = timestamp
        self.updated_timestamp = timestamp + timedelta(minutes=1)
        self.session = Session(
            SESSION_ID,
            OWNER,
            "New chat",
            {"course_id": 7},
            created_at=timestamp,
            updated_at=timestamp,
            message_count=2,
        )
        self.messages = (
            Message(SESSION_ID, 1, RUN_ID, "user", "hello", created_at=timestamp),
            Message(
                SESSION_ID,
                2,
                RUN_ID,
                "assistant",
                "Hello",
                {"run_status": "completed"},
                timestamp,
            ),
        )

    async def create_session(self, principal, context):
        assert principal == OWNER
        self.session = replace(self.session, context=dict(context), message_count=0)
        return self.session

    async def list_sessions(self, principal):
        return [self.session]

    async def get_session(self, principal, session_id):
        if principal != OWNER or session_id != SESSION_ID:
            raise SessionNotFound(session_id)
        return self.session

    async def get_session_detail(self, principal, session_id):
        return SessionDetail(
            session=await self.get_session(principal, session_id),
            messages=self.messages,
            created_at=self.timestamp,
            updated_at=self.timestamp,
        )

    async def update_session(
        self,
        principal,
        session_id,
        *,
        title=None,
        context=None,
        context_mode="merge",
    ):
        await self.get_session(principal, session_id)
        next_context = self.session.context
        if context is not None:
            next_context = (
                {**self.session.context, **context}
                if context_mode == "merge"
                else dict(context)
            )
        self.session = replace(
            self.session,
            title=title if title is not None else self.session.title,
            context=next_context,
            updated_at=self.updated_timestamp,
        )
        return self.session

    async def delete_session(self, principal, session_id):
        await self.get_session(principal, session_id)


class FakeAgentSessionService:
    def __init__(self) -> None:
        self.busy = False
        self.before = None
        timestamp = datetime(2026, 8, 6, tzinfo=UTC)
        self.detail = AgentSessionDetail(
            session=Session(
                SESSION_ID,
                OWNER,
                "Agent",
                {},
                created_at=timestamp,
                updated_at=timestamp,
                kind=SessionKind.AGENT,
            ),
            messages=[
                Message(SESSION_ID, 1, RUN_ID, "user", "hello", created_at=timestamp)
            ],
            active_run=Run(
                RUN_ID, SESSION_ID, RunStatus.RUNNING, RunKind.CHAT, "deepseek-flash"
            ),
        )

    async def open(self, principal):
        assert principal == OWNER
        return self.detail

    async def identity(self, principal):
        assert principal == OWNER
        return self.detail.session.id

    async def restart(self, principal, *, expected_session_id=None):
        assert principal == OWNER
        self.expected = expected_session_id
        if self.busy:
            raise SessionBusy
        return replace(self.detail, messages=[], active_run=None)

    async def messages_before(self, principal, before):
        assert principal == OWNER
        self.before = before
        return self.detail.messages


class FakeRunService:
    def __init__(self) -> None:
        self.run = Run(
            RUN_ID, SESSION_ID, RunStatus.QUEUED, RunKind.CHAT, "deepseek-flash"
        )
        self.start_token = None
        self.start_page_context = None
        self.approval_calls = 0
        self.approval_error = None
        self.decision = None
        self.decisions = None
        self.pause_sequence = None

    async def start(
        self,
        principal,
        session_id,
        prompt,
        model_id,
        idempotency_key,
        subject_token,
        page_context=None,
    ):
        self.start_token = subject_token
        self.start_page_context = page_context
        return replace(self.run, model_id=model_id)

    async def find_by_idempotency_key(self, principal, session_id, idempotency_key):
        return self.run if idempotency_key == "accepted-before" else None

    async def get(self, principal, run_id):
        if principal != OWNER or run_id != RUN_ID:
            raise RunNotFound(run_id)
        return self.run

    async def cancel(self, principal, run_id):
        await self.get(principal, run_id)
        self.run = replace(self.run, cancel_requested=True)
        return self.run

    async def approve(
        self,
        principal,
        run_id,
        decision,
        subject_token,
        *,
        decisions=None,
        pause_sequence=None,
    ):
        self.approval_calls += 1
        if self.approval_error is not None:
            raise self.approval_error
        self.decision = decision
        self.decisions = decisions
        self.pause_sequence = pause_sequence
        await self.get(principal, run_id)
        return self.run

    async def answer(self, principal, run_id, answer, subject_token, *, pause_sequence=None):
        await self.get(principal, run_id)
        return self.run


class FakeEventReader:
    async def get_run(self, principal, run_id):
        if run_id != RUN_ID:
            raise RunNotFound(run_id)
        return Run(
            RUN_ID, SESSION_ID, RunStatus.COMPLETED, RunKind.CHAT, "deepseek-flash", 0
        )

    async def list_after(self, principal, run_id, after):
        return []


class FakeActiveRunReader:
    async def list_for_owner(self, principal):
        return []


class FakeArtifactService:
    def __init__(self) -> None:
        self.artifact = Artifact(
            ARTIFACT_ID,
            SESSION_ID,
            RUN_ID,
            "output",
            "answer.txt",
            "text/plain",
            5,
            "sum",
        )

    async def put(self, principal, **kwargs):
        return self.artifact

    async def list(self, principal, session_id, **kwargs):
        if session_id != SESSION_ID:
            raise ArtifactNotFound()
        return [self.artifact]

    async def get_metadata(self, principal, artifact_id):
        if artifact_id != ARTIFACT_ID:
            raise ArtifactNotFound()
        return self.artifact

    async def get_content(self, principal, artifact_id):
        await self.get_metadata(principal, artifact_id)
        return b"hello"

    async def get_download_url(self, principal, artifact_id):
        await self.get_metadata(principal, artifact_id)
        return "https://objects.test/answer.txt"


class FakeUsageService:
    async def get_usage_summary(self, principal):
        return UsageSummary(13, 8, 2, datetime(2026, 8, 6, tzinfo=UTC))


class FakeReadiness:
    async def check(self):
        return {"database": "ready", "queue": "ready", "settings": "ready"}


def make_catalog() -> ModelCatalog:
    env = {"OPENAI_API_KEY": "k", "DEEPSEEK_API_KEY": "k"}
    config = parse_model_config(
        {
            "default": "deepseek-flash",
            "models": [
                {"id": "openai-nano", "provider": "openai", "model": "gpt-5-nano",
                 "display_name": "gpt-5-nano", "max_input_tokens": 400_000},
                {"id": "deepseek-flash", "provider": "deepseek", "max_input_tokens": 1_000_000},
            ],
        },
        env,
        lambda kind, model: None,
    )
    return ModelCatalog(config, env=env)


def make_client(catalog: ModelCatalog | None = None) -> tuple[TestClient, FakeRunService]:
    app = create_app()
    runs = FakeRunService()
    app.dependency_overrides[current_principal] = lambda: OWNER
    app.dependency_overrides[current_bearer_token] = lambda: "subject-token"
    app.dependency_overrides[get_session_service] = FakeSessionService
    app.dependency_overrides[get_run_service] = lambda: runs
    app.dependency_overrides[get_event_reader] = FakeEventReader
    app.dependency_overrides[get_active_run_reader] = FakeActiveRunReader
    app.dependency_overrides[get_artifact_service] = FakeArtifactService
    app.dependency_overrides[get_usage_service] = FakeUsageService
    app.dependency_overrides[get_readiness_probe] = FakeReadiness
    selected = catalog or make_catalog()
    app.dependency_overrides[get_model_catalog] = lambda: selected
    return TestClient(app), runs


def test_canonical_routes_validate_and_use_bearer_subject_token() -> None:
    client, runs = make_client()
    created = client.post("/v1/sessions", json={"context": {"course_id": 7}})
    assert created.status_code == 201
    assert created.json() == {
        "session_id": str(SESSION_ID),
        "title": "New chat",
        "context": {"course_id": 7},
        "created_at": "2026-08-06T00:00:00Z",
        "updated_at": "2026-08-06T00:00:00Z",
        "message_count": 0,
    }
    started = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "browser-message-1"},
        json={"message": "hello", "model_id": "deepseek-flash"},
    )
    assert started.status_code == 202
    assert started.json()["run_id"] == str(RUN_ID)
    assert runs.start_token == "subject-token"

    missing_key = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        json={"message": "hello", "model_id": "deepseek-flash"},
    )
    assert missing_key.status_code == 422
    assert missing_key.json()["error"]["code"] == "VALIDATION_ERROR"


def test_session_detail_returns_persisted_messages_and_timestamps() -> None:
    client, _ = make_client()

    response = client.get(f"/v1/sessions/{SESSION_ID}")

    assert response.status_code == 200
    assert response.json() == {
        "session_id": str(SESSION_ID),
        "title": "New chat",
        "context": {"course_id": 7},
        "created_at": "2026-08-06T00:00:00Z",
        "updated_at": "2026-08-06T00:00:00Z",
        "message_count": 2,
        "messages": [
            {
                "session_id": str(SESSION_ID),
                "ordinal": 1,
                "run_id": str(RUN_ID),
                "role": "user",
                "content": "hello",
                "metadata": {},
                "created_at": "2026-08-06T00:00:00Z",
            },
            {
                "session_id": str(SESSION_ID),
                "ordinal": 2,
                "run_id": str(RUN_ID),
                "role": "assistant",
                "content": "Hello",
                "metadata": {"run_status": "completed"},
                "created_at": "2026-08-06T00:00:00Z",
            },
        ],
    }


def test_session_list_and_mutations_return_authoritative_summary_fields() -> None:
    client, _ = make_client()

    listed = client.get("/v1/sessions")
    updated = client.patch(
        f"/v1/sessions/{SESSION_ID}",
        json={
            "context": {
                "task_manifest": {
                    "schema_version": 1,
                    "task_type": "grading.question",
                    "context": {"contest_id": "contest-1", "question_id": "q-1"},
                }
            },
            "context_mode": "merge",
        },
    )
    replaced = client.patch(
        f"/v1/sessions/{SESSION_ID}",
        json={"context": {"locale": "en"}, "context_mode": "replace"},
    )

    assert listed.json()["results"][0] == {
        "session_id": str(SESSION_ID),
        "title": "New chat",
        "context": {"course_id": 7},
        "created_at": "2026-08-06T00:00:00Z",
        "updated_at": "2026-08-06T00:00:00Z",
        "message_count": 2,
    }
    assert updated.status_code == 200
    assert updated.json()["context"] == {
        "course_id": 7,
        "task_manifest": {
            "schema_version": 1,
            "task_type": "grading.question",
            "context": {"contest_id": "contest-1", "question_id": "q-1"},
        },
    }
    assert updated.json()["created_at"] == "2026-08-06T00:00:00Z"
    assert updated.json()["updated_at"] == "2026-08-06T00:01:00Z"
    assert updated.json()["message_count"] == 2
    assert replaced.json()["context"] == {"locale": "en"}


def test_workspace_flag_uses_verified_subject_and_defaults_to_disabled(monkeypatch):
    client, _ = make_client()
    monkeypatch.delenv("AI_AGENT_TEACHERS", raising=False)
    path = "/v1/agent-session"
    assert client.get(path + "/access").json() == {"allowed": False}
    for result in (
        client.post(path),
        client.get(path + "/tasks"),
        client.get(path + "/preferences"),
        client.patch(path + "/preferences", json={"instructions": "remember"}),
    ):
        assert result.status_code == 403
        assert result.json()["error"]["code"] == "AGENT_ACCESS_DENIED"
    monkeypatch.setenv("AI_AGENT_TEACHERS", "teacher-10")
    assert not client.get(path + "/access").json()["allowed"]
    monkeypatch.setenv("AI_AGENT_TEACHERS", "other, teacher-1 ")
    assert client.get(path + "/access").json()["allowed"]


def test_teacher_memory_patch_cannot_change_account_limits(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, MagicMock
    from api.routers import agent_preferences
    from application import agent_policy

    client, _ = make_client()
    monkeypatch.setenv("AI_AGENT_TEACHERS", OWNER.subject)
    db = MagicMock()
    db.__aenter__.return_value = db
    client.app.state.agent_db = lambda: db
    repo = AsyncMock(return_value=SimpleNamespace(instructions="整數配分"))
    monkeypatch.setattr(agent_preferences, "preferences", repo)
    monkeypatch.setattr(agent_policy, "usage", AsyncMock(return_value={"tokens_today": 42, "token_limit": 100}))
    path = "/v1/agent-session/preferences"
    for invalid in (
        {"instructions": "x" * 2001},
        {"token_limit": 10000},
    ):
        assert client.patch(path, json=invalid).status_code == 422
    repo.assert_not_awaited()
    response = client.patch(path, json={"instructions": "整數配分"})
    assert response.status_code == 200
    assert response.json()["instructions"] == "整數配分"
    assert response.json()["tokens_today"] == 42
    repo.assert_awaited_once_with(db, OWNER, {"instructions": "整數配分"})


def test_agent_session_returns_messages_and_the_active_run(monkeypatch) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    client, _ = make_client()
    client.app.dependency_overrides[get_agent_session_service] = FakeAgentSessionService

    response = client.post("/v1/agent-session")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "session_id",
        "created_at",
        "updated_at",
        "messages",
        "active_run",
    }
    assert body["session_id"] == str(SESSION_ID)
    assert [message["ordinal"] for message in body["messages"]] == [1]
    assert body["active_run"]["run_id"] == str(RUN_ID)


def test_agent_session_restart_returns_an_empty_session_or_conflict(monkeypatch) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    client, _ = make_client()
    service = FakeAgentSessionService()
    client.app.dependency_overrides[get_agent_session_service] = lambda: service

    restarted = client.post("/v1/agent-session/restart")
    assert restarted.status_code == 200
    assert restarted.json()["messages"] == []
    assert restarted.json()["active_run"] is None

    assert service.expected is None
    ident = client.get("/v1/agent-session/identity").json()
    assert ident == {"session_id": str(service.detail.session.id)}
    request = {"expected_session_id": ident["session_id"]}
    assert client.post("/v1/agent-session/restart", json=request).status_code == 200
    assert service.expected == service.detail.session.id
    assert client.post("/v1/agent-session/restart", json={"force": True}).status_code == 422
    service.busy = True
    refused = client.post("/v1/agent-session/restart")
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "SESSION_BUSY"


def test_agent_session_messages_require_an_ordinal_cursor(monkeypatch) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    client, _ = make_client()
    service = FakeAgentSessionService()
    client.app.dependency_overrides[get_agent_session_service] = lambda: service

    page = client.get("/v1/agent-session/messages", params={"before": 51})
    assert page.status_code == 200
    assert set(page.json()) == {"messages"}
    assert [message["ordinal"] for message in page.json()["messages"]] == [1]
    assert service.before == 51

    assert client.get("/v1/agent-session/messages").status_code == 422
    assert (
        client.get("/v1/agent-session/messages", params={"before": 0}).status_code
        == 422
    )


def test_session_update_requires_a_title_or_context() -> None:
    client, _ = make_client()

    response = client.patch(f"/v1/sessions/{SESSION_ID}", json={})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize(
    "model_id",
    ["invented-model", "deepseek-v4", "deepseek-v4-thinking", "deepseek-v4-flash", "deepseek-v4-pro"],
)
def test_invalid_model_is_rejected_before_command_service(model_id: str) -> None:
    client, runs = make_client()

    invalid_model = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "unknown-model"},
        json={"message": "hello", "model_id": model_id},
    )

    assert invalid_model.status_code == 422
    assert invalid_model.json()["error"]["code"] == "MODEL_NOT_AVAILABLE"
    assert runs.start_token is None


def test_invalid_approval_is_rejected_before_command_service() -> None:
    client, runs = make_client()

    invalid_decision = client.post(
        f"/v1/runs/{RUN_ID}/approve",
        json={"decision": "maybe"},
    )

    assert invalid_decision.status_code == 422
    assert invalid_decision.json()["error"]["code"] == "VALIDATION_ERROR"
    assert runs.approval_calls == 0


def test_approve_accepts_the_single_decision_field() -> None:
    client, runs = make_client()

    response = client.post(f"/v1/runs/{RUN_ID}/approve", json={"decision": "approve"})

    assert response.status_code == 200
    assert (runs.decision, runs.decisions) == ("approve", None)


def test_approve_passes_each_decision_to_the_service() -> None:
    client, runs = make_client()
    decisions = [
        {"type": "approve"},
        {"type": "edit", "args": {"action": "update", "question_id": "q1", "score": 6}},
        {"type": "reject", "message": "字" * 10_000},
        {"type": "reject"},
    ]

    response = client.post(
        f"/v1/runs/{RUN_ID}/approve",
        json={"decisions": decisions, "pause_sequence": 7},
    )

    assert response.status_code == 200
    assert (runs.decision, runs.decisions, runs.pause_sequence) == (None, decisions, 7)


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"pause_sequence": 7},
        {"decision": "approve", "pause_sequence": 7},
        {"decision": "approve", "decisions": [{"type": "approve"}]},
        {"decision": "approve", "decisions": [{"type": "approve"}], "pause_sequence": 7},
        {"decisions": [{"type": "approve"}]},
        {"decisions": [{"type": "approve"}], "pause_sequence": 0},
        *(
            {"decisions": decisions, "pause_sequence": 7}
            for decisions in (
                [],
                [{"type": "maybe"}],
                [{"type": "edit"}],
                [{"type": "edit", "args": []}],
                [{"type": "edit", "args": {}, "name": "qjudge_grading"}],
                [{"type": "approve", "args": {}}],
                [{"type": "reject", "message": "字" * 10_001}],
            )
        ),
    ],
)
def test_malformed_decisions_are_rejected_before_command_service(body) -> None:
    client, runs = make_client()

    response = client.post(f"/v1/runs/{RUN_ID}/approve", json=body)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert runs.approval_calls == 0


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (InvalidApprovalDecision("mismatch"), 422, "INVALID_APPROVAL_DECISION"),
        (StaleApproval(RUN_ID), 409, "RUN_STATE_CONFLICT"),
    ],
)
def test_refused_decisions_have_stable_error_codes(error, status, code) -> None:
    client, runs = make_client()
    runs.approval_error = error

    response = client.post(
        f"/v1/runs/{RUN_ID}/approve",
        json={"decisions": [{"type": "approve"}], "pause_sequence": 7},
    )

    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_every_error_has_stable_envelope_and_echoed_request_id() -> None:
    client, _ = make_client()
    response = client.get(
        f"/v1/runs/{uuid4()}", headers={"X-Request-ID": "request-from-gateway"}
    )
    assert response.status_code == 404
    assert response.headers["X-Request-ID"] == "request-from-gateway"
    assert response.json() == {
        "error": {
            "code": "RUN_NOT_FOUND",
            "message": "Run was not found.",
            "retryable": False,
            "request_id": "request-from-gateway",
        }
    }


def test_usage_and_models_never_expose_price_cost_or_credit() -> None:
    client, _ = make_client()
    usage = client.get("/v1/usage")
    assert usage.status_code == 200
    assert usage.json() == {
        "total_input_tokens": 13,
        "total_output_tokens": 8,
        "total_runs": 2,
        "updated_at": "2026-08-06T00:00:00Z",
    }
    models = client.get("/v1/models")
    assert models.status_code == 200
    assert models.json()["models"] == [
        {"model_id": "openai-nano", "display_name": "gpt-5-nano", "description": "", "is_default": False},
        {"model_id": "deepseek-flash", "display_name": "deepseek-flash", "description": "", "is_default": True},
    ]
    forbidden = {"price", "pricing", "cost", "credits", "entitlement"}
    assert all(forbidden.isdisjoint(model) for model in models.json()["models"])


def test_health_is_public_and_artifacts_are_owner_scoped() -> None:
    client, _ = make_client()
    assert client.get("/health/live").json() == {"status": "ok"}
    assert client.get("/health/ready").status_code == 200
    metadata = client.get(f"/v1/artifacts/{ARTIFACT_ID}")
    assert metadata.status_code == 200
    assert metadata.json()["artifact_id"] == str(ARTIFACT_ID)
    content = client.get(f"/v1/artifacts/{ARTIFACT_ID}/content")
    assert content.content == b"hello"
    assert content.headers["content-type"] == "application/octet-stream"
    assert content.headers["content-disposition"].startswith("attachment;")
    assert content.headers["x-content-type-options"] == "nosniff"
    download = client.get(
        f"/v1/artifacts/{ARTIFACT_ID}/download", follow_redirects=False
    )
    assert download.status_code == 307
    assert download.headers["location"] == "https://objects.test/answer.txt"


@pytest.mark.parametrize(
    ("filename", "content_type"),
    [("payload.html", "text/html"), ("payload.svg", "image/svg+xml")],
)
def test_active_artifact_content_is_forced_to_safe_download(
    filename: str, content_type: str
) -> None:
    client, _ = make_client()

    class ActiveContentArtifacts(FakeArtifactService):
        def __init__(self) -> None:
            super().__init__()
            self.artifact = replace(
                self.artifact,
                filename=filename,
                content_type=content_type,
            )

    client.app.dependency_overrides[get_artifact_service] = ActiveContentArtifacts
    response = client.get(f"/v1/artifacts/{ARTIFACT_ID}/content")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"].startswith("attachment;")
    assert response.headers["x-content-type-options"] == "nosniff"


def test_artifact_create_rejects_invalid_mime_syntax() -> None:
    client, _ = make_client()
    response = client.post(
        "/v1/artifacts",
        json={
            "session_id": str(SESSION_ID),
            "step": "output",
            "filename": "bad.bin",
            "content_type": "text/html\r\nX-Evil: yes",
            "content_base64": "aGVsbG8=",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_readiness_failure_uses_the_request_correlation_id() -> None:
    client, _ = make_client()

    class NotReady:
        async def check(self):
            return {"database": "not_ready", "queue": "ready", "settings": "ready"}

    client.app.dependency_overrides[get_readiness_probe] = NotReady
    response = client.get("/health/ready", headers={"X-Request-ID": "ready-request"})
    assert response.status_code == 503
    assert response.json()["error"]["request_id"] == "ready-request"


@pytest.mark.asyncio
async def test_api_readiness_does_not_require_worker_provider_credentials() -> None:
    class HealthyConnection:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, traceback):
            return None

        async def execute(self, statement):
            return None

    class HealthyEngine:
        def connect(self):
            return HealthyConnection()

    class HealthyRedis:
        async def ping(self):
            return True

    base = {
        "AI_DATABASE_URL": "postgresql://qjudge_ai@db/ai",
        "ai_redis_url": "redis://queue/2",
        "credential_lease_secret": "x" * 32,
    }
    api_settings = Settings(_env_file=None, **base)
    probe = _ReadinessProbe(
        engine=HealthyEngine(),
        redis=HealthyRedis(),
        settings=api_settings,
        oauth_issuer="https://issuer.test",
        oauth_jwks_url="https://issuer.test/jwks",
    )

    ready_checks = await probe.check()

    assert set(ready_checks.values()) == {"ready"}
    assert "providers" not in ready_checks


def test_unknown_exception_does_not_leak_internal_details() -> None:
    client, _ = make_client()

    class ExplodingUsage:
        async def get_usage_summary(self, principal):
            raise RuntimeError("database-password=secret")

    client.app.dependency_overrides[get_usage_service] = ExplodingUsage
    with TestClient(client.app, raise_server_exceptions=False) as safe_client:
        response = safe_client.get(
            "/v1/usage",
            headers={
                "X-Request-ID": "exploding-request",
                "traceparent": "00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01",
            },
        )
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert response.headers["X-Request-ID"] == "exploding-request"
    assert response.headers["traceparent"] == (
        "00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-bbbbbbbbbbbbbbbb-01"
    )
    assert "database-password" not in response.text


def test_start_run_accepts_null_model_id_and_uses_default() -> None:
    client, _ = make_client()
    created = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "null-model"},
        json={"message": "hello", "model_id": None},
    )
    assert created.status_code == 202
    assert created.json()["model_id"] == "deepseek-flash"


def test_agent_only_models_cannot_be_selected_by_chat(monkeypatch) -> None:
    full = ModelCatalog(parse_model_config({"models": [
        {"id": "private", "provider": "openai", "agent_only": True, "max_input_tokens": 1000},
        {"id": "general", "provider": "openai", "max_input_tokens": 1000},
    ]}, {"OPENAI_API_KEY": "test"}))
    monkeypatch.setattr("main.process_model_catalog", lambda: full)
    client, _ = make_client()
    del client.app.dependency_overrides[get_model_catalog]
    listing = client.get("/v1/models")
    assert [(m["model_id"], m["is_default"]) for m in listing.json()["models"]] == [
        ("general", True)
    ]
    response = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "attempt-private"},
        json={"message": "hello", "model_id": "private"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "MODEL_NOT_AVAILABLE"


def test_start_run_rejects_unavailable_model() -> None:
    client, _ = make_client()
    response = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "gone-model"},
        json={"message": "hello", "model_id": "removed-model"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "MODEL_NOT_AVAILABLE"
    assert response.json()["error"]["retryable"] is False


def test_retried_start_returns_the_accepted_run_after_its_model_disappears() -> None:
    client, _ = make_client(ModelCatalog(None, ("models.yml: not found",)))
    retried = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "accepted-before"},
        json={"message": "hello", "model_id": "deepseek-flash"},
    )
    assert retried.status_code == 202
    assert retried.json()["run_id"] == str(RUN_ID)

    fresh = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "new-request"},
        json={"message": "hello", "model_id": "deepseek-flash"},
    )
    assert fresh.status_code == 503
    assert fresh.json()["error"]["code"] == "MODEL_CONFIG_INVALID"


def test_invalid_model_config_is_reported_without_breaking_readiness() -> None:
    client, _ = make_client(ModelCatalog(None, ("OPENAI_API_KEY: not set in deploy/ai/keys.env",)))
    models = client.get("/v1/models")
    assert models.status_code == 503
    assert models.json()["error"]["code"] == "MODEL_CONFIG_INVALID"
    assert "OPENAI_API_KEY" not in models.json()["error"]["message"]
    started = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "invalid-config"},
        json={"message": "hello"},
    )
    assert started.status_code == 503
    assert started.json()["error"]["code"] == "MODEL_CONFIG_INVALID"
    assert client.get("/health/ready").status_code == 200


def test_empty_catalog_lists_no_models() -> None:
    client, _ = make_client(ModelCatalog(parse_model_config({}, {}, lambda kind, model: None), env={}))
    assert client.get("/v1/models").json() == {"models": []}


PAGE_CONTEXT = {
    "path": "/classrooms/12/contest/A/admin",
    "segments": [
        {"type": "classroom", "label": "資工一甲", "ids": {"classroom_id": "12"}},
        {"type": "contest", "label": "期中考", "ids": {"contest_id": "A"}},
    ],
}


def test_start_run_forwards_page_context() -> None:
    client, runs = make_client()
    started = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "with-page"},
        json={"message": "hello", "page_context": PAGE_CONTEXT},
    )
    assert started.status_code == 202
    assert runs.start_page_context == PAGE_CONTEXT


def test_start_run_without_page_context_passes_none() -> None:
    client, runs = make_client()
    started = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "without-page"},
        json={"message": "hello"},
    )
    assert started.status_code == 202
    assert runs.start_page_context is None


@pytest.mark.parametrize(
    "page_context",
    [
        {"path": "/x", "segments": []},
        {"path": "/x", "segments": [{"type": "lab", "label": "x", "ids": {}}]},
        {
            "path": "/x",
            "segments": [
                {"type": "contest", "label": "a", "ids": {}},
                {"type": "contest", "label": "b", "ids": {}},
            ],
        },
        {"path": "/x" * 251, "segments": [{"type": "contest", "label": "a", "ids": {}}]},
        {"path": "/x", "segments": [{"type": "contest", "label": "a" * 201, "ids": {}}]},
        {
            "path": "/x",
            "segments": [
                {
                    "type": "contest",
                    "label": "a",
                    "ids": {f"k{index}": "v" for index in range(5)},
                }
            ],
        },
        {
            "path": "/x",
            "segments": [{"type": "contest", "label": "a", "ids": {"contest_id": "v" * 65}}],
        },
    ],
)
def test_start_run_rejects_malformed_page_context(page_context) -> None:
    client, _ = make_client()
    response = client.post(
        f"/v1/sessions/{SESSION_ID}/runs",
        headers={"Idempotency-Key": "bad-page"},
        json={"message": "hello", "page_context": page_context},
    )
    assert response.status_code == 422
