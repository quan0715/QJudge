from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy.exc import OperationalError, TimeoutError as PoolTimeoutError

from domain.model_catalog import ModelNotAvailable
from domain.models import Principal, Run, RunKind, RunStatus, SessionKind, Usage
from domain.ports import (
    CredentialLease,
    CredentialLeaseKey,
    ExchangedToken,
    McpAuthFailed,
    McpUnavailable,
    TraceContext,
)
from infrastructure.agent.deepagent_adapter import AgentOperation
from worker.runtime import (
    ClaimMode,
    RunClaim,
    WorkerCredentialResolver,
    WorkerRuntime,
)

TRACE = TraceContext(request_id="request-1", traceparent="trace-1")


class FakeRuns:
    def __init__(
        self,
        run: Run,
        owner: Principal,
        *,
        prompt: str = "hello",
        page_context: dict | None = None,
        previous_page_context: dict | None = None,
        tool_policy: dict | None = None,
        session_kind: SessionKind = SessionKind.CHAT,
    ) -> None:
        self.run = run
        self.owner = owner
        self.prompt = prompt
        self.page_context = page_context
        self.previous_page_context = previous_page_context
        self.tool_policy = tool_policy
        self.session_kind = session_kind
        self.claims = 0
        self.events: list[dict] = []
        self.heartbeats = 0
        self.dispatches: list[tuple] = []
        self._lock = asyncio.Lock()

    async def claim_for_execution(self, run_id):
        async with self._lock:
            if self.run.id != run_id:
                return None
            if self.run.status is RunStatus.QUEUED:
                self.run = replace(self.run, status=RunStatus.RUNNING)
                self.claims += 1
                return RunClaim(
                    ClaimMode.EXECUTE,
                    self.run,
                    self.owner,
                    self.prompt,
                    page_context=self.page_context,
                    previous_page_context=self.previous_page_context,
                    tool_policy=self.tool_policy,
                    session_kind=self.session_kind,
                )
            if (
                self.run.status
                in {RunStatus.AWAITING_APPROVAL, RunStatus.AWAITING_USER_ANSWER}
                and self.run.cancel_requested
            ):
                self.claims += 1
                return RunClaim(ClaimMode.CANCEL_REPAIR, self.run, self.owner, None)
            return None

    async def cancel_requested(self, run_id):
        return self.run.cancel_requested

    async def heartbeat(self, run_id, execution_epoch):
        self.heartbeats += 1
        return True

    async def execution_active(self, run_id, execution_epoch):
        return self.run.status is RunStatus.RUNNING

    async def begin_cancel_repair(self, run_id, execution_epoch):
        return True

    async def append_event(self, run_id, execution_epoch, event):
        self.events.append(event)
        if event["type"] == "run_completed":
            self.run = replace(self.run, status=RunStatus.COMPLETED)
        elif event["type"] == "run_cancelled":
            self.run = replace(self.run, status=RunStatus.CANCELLED)
        elif event["type"] == "run_failed":
            self.run = replace(
                self.run,
                status=RunStatus.FAILED,
                error_code=event["error_code"],
            )
        return True

    async def complete_cancel_repair(self, run_id, execution_epoch):
        return await self.append_event(
            run_id, execution_epoch, {"type": "run_cancelled"}
        )

    async def dispatch_next_after_terminal(self, run_id, lease_key, trace):
        self.dispatches.append((run_id, lease_key, trace))


class FakeCredentials:
    def __init__(self, *, token: str = "mcp-token", error=None) -> None:
        self.token = token
        self.error = error
        self.calls = 0

    def key_for(self, principal):
        return CredentialLeaseKey(f"lease:{principal.subject}")

    async def worker_token(self, lease_key, *, retry_exchange_once):
        self.calls += 1
        assert retry_exchange_once is True
        if self.error:
            raise self.error
        return self.token


class FakeAgent:
    def __init__(self, events=None) -> None:
        self.events = events or [
            {"type": "usage_report", "input_tokens": 4, "output_tokens": 2},
            {"type": "run_completed"},
        ]
        self.commands = []

    async def execute(self, command) -> AsyncIterator[dict]:
        self.commands.append(command)
        for event in self.events:
            yield event


class SlowAgent(FakeAgent):
    async def execute(self, command) -> AsyncIterator[dict]:
        self.commands.append(command)
        await asyncio.sleep(0.035)
        yield {"type": "run_completed"}


class CloseAwareAgent(FakeAgent):
    def __init__(self) -> None:
        super().__init__()
        self.closed = False

    async def execute(self, command) -> AsyncIterator[dict]:
        self.commands.append(command)
        try:
            yield {"type": "run_completed"}
        finally:
            self.closed = True


class FakeCheckpoints:
    def __init__(self) -> None:
        self.repairs = []

    async def repair_cancelled_run(self, session_id):
        self.repairs.append(session_id)


def make_run(**changes) -> Run:
    run = Run(
        id=uuid4(),
        session_id=uuid4(),
        status=RunStatus.QUEUED,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    return replace(run, **changes)


@pytest.mark.asyncio
async def test_duplicate_delivery_calls_agent_once() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    agent = FakeAgent()
    runtime = WorkerRuntime(
        runs, FakeCredentials(), agent, FakeCheckpoints(), heartbeat_seconds=0.01
    )

    await asyncio.gather(
        runtime.execute(run.id, "lease:subject", TRACE),
        runtime.execute(run.id, "lease:subject", TRACE),
    )

    assert [command.run_id for command in agent.commands] == [run.id]
    assert runs.claims == 1


@pytest.mark.asyncio
async def test_task_expired_lease_tells_teacher_to_reauthenticate_without_model_call(monkeypatch):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"), session_kind=SessionKind.TASK)
    agent = FakeAgent()
    credentials = FakeCredentials(error=McpAuthFailed("missing lease"))
    worker = WorkerRuntime(runs, credentials, agent, FakeCheckpoints())
    await worker.execute(run.id, "lease:subject", TRACE)
    assert not agent.commands
    assert runs.run.error_code == "MCP_AUTH_FAILED"
    failure = runs.events[-1]
    assert failure["type"] == "run_failed"
    assert failure["error_code"] == runs.run.error_code
    message = failure["message"]
    assert isinstance(message, str) and message.strip()
    assert message != failure["error_code"]
    assert str(credentials.error) not in message


@pytest.mark.asyncio
async def test_foreign_lease_key_fails_before_credentials_or_agent() -> None:
    run = make_run()
    owner = Principal("issuer", "subject")
    runs = FakeRuns(run, owner)
    credentials = FakeCredentials()
    agent = FakeAgent()
    runtime = WorkerRuntime(runs, credentials, agent, FakeCheckpoints())

    await runtime.execute(run.id, "lease:another-subject", TRACE)

    assert credentials.calls == 0
    assert agent.commands == []
    assert runs.run.error_code == "MCP_AUTH_FAILED"


@pytest.mark.asyncio
async def test_unrecoverable_mcp_failure_never_calls_model() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    agent = FakeAgent()
    runtime = WorkerRuntime(
        runs,
        FakeCredentials(error=McpUnavailable("offline")),
        agent,
        FakeCheckpoints(),
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands == []
    assert runs.run.error_code == "MCP_UNAVAILABLE"
    assert runs.dispatches == [(run.id, "lease:subject", TRACE)]


class UnavailableModelAgent(FakeAgent):
    async def execute(self, command) -> AsyncIterator[dict]:
        self.commands.append(command)
        raise ModelNotAvailable(command.model_id)
        yield {}  # pragma: no cover - makes this an async generator


@pytest.mark.asyncio
async def test_model_removed_before_execution_reports_model_error() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    runtime = WorkerRuntime(
        runs, FakeCredentials(), UnavailableModelAgent(), FakeCheckpoints()
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert runs.run.error_code == "MODEL_NOT_AVAILABLE"


@pytest.mark.asyncio
async def test_paused_cancel_repairs_without_credentials_or_agent() -> None:
    run = make_run(
        status=RunStatus.AWAITING_USER_ANSWER,
        cancel_requested=True,
    )
    owner = Principal("issuer", "subject")
    runs = FakeRuns(run, owner)
    credentials = FakeCredentials(error=AssertionError("must not resolve"))
    agent = FakeAgent()
    checkpoints = FakeCheckpoints()
    runtime = WorkerRuntime(runs, credentials, agent, checkpoints)

    await runtime.execute(run.id, None, TRACE)

    assert credentials.calls == 0
    assert agent.commands == []
    assert checkpoints.repairs == [run.session_id]
    assert runs.events == [{"type": "run_cancelled"}]
    assert runs.dispatches == [(run.id, "lease:subject", TRACE)]


@pytest.mark.parametrize("status", [RunStatus.AWAITING_APPROVAL, RunStatus.AWAITING_USER_ANSWER])
@pytest.mark.parametrize("export_fails", [False, True])
async def test_paused_cancel_exports_before_terminal_without_resuming_model(status, export_fails):
    run = make_run(status=status, cancel_requested=True)
    runs = FakeRuns(run, Principal("issuer", "subject"))
    agent = FakeAgent()
    exported = []

    async def export(claim):
        assert runs.events == []  # Downloads are ready when cancellation becomes visible.
        exported.append(claim.run.id)
        if export_fails:
            raise OSError("storage unavailable")

    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints(),
                            finalize_paused_cancel=export)
    await runtime.execute(run.id, None, TRACE)
    await runtime.execute(run.id, None, TRACE)  # Duplicate delivery must not export again.

    assert exported == [run.id]
    assert agent.commands == []
    assert runs.events == [{"type": "run_cancelled"}]
    assert runs.dispatches == [(run.id, "lease:subject", TRACE)]


@pytest.mark.asyncio
async def test_heartbeat_runs_independently_of_agent_events() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    runtime = WorkerRuntime(
        runs,
        FakeCredentials(),
        SlowAgent(),
        FakeCheckpoints(),
        heartbeat_seconds=0.005,
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert runs.heartbeats >= 2


@pytest.mark.asyncio
async def test_terminal_event_closes_agent_transport_before_task_returns() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    agent = CloseAwareAgent()
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.closed is True


@pytest.mark.asyncio
async def test_resume_command_uses_persisted_answer() -> None:
    run = make_run(
        kind=RunKind.RESUME,
        pause_payload={"command": {"type": "answer", "answer": "yes"}},
    )
    policy = {"qjudge_grading": {"deny_actions": ["grade"]}}
    runs = FakeRuns(run, Principal("issuer", "subject"), prompt="ignored", tool_policy=policy)
    agent = FakeAgent([{"type": "run_completed"}])
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands[0].tool_policy == policy
    assert agent.commands[0].operation is AgentOperation.ANSWER
    assert agent.commands[0].answer == "yes"
    assert agent.commands[0].prompt is None


@pytest.mark.asyncio
async def test_resume_command_passes_decisions() -> None:
    decisions = [{"type": "approve"}, {"type": "reject", "message": "Harder options"}]
    run = make_run(
        kind=RunKind.RESUME,
        pause_payload={"command": {"type": "approval", "decisions": decisions}},
    )
    agent = FakeAgent([{"type": "run_completed"}])
    runtime = WorkerRuntime(
        FakeRuns(run, Principal("issuer", "subject")),
        FakeCredentials(),
        agent,
        FakeCheckpoints(),
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands[0].operation is AgentOperation.APPROVE
    assert agent.commands[0].approval == {"decisions": decisions}


@pytest.mark.asyncio
async def test_resume_command_still_accepts_a_single_decision() -> None:
    run = make_run(
        kind=RunKind.RESUME,
        pause_payload={"command": {"type": "approval", "decision": "approve"}},
    )
    agent = FakeAgent([{"type": "run_completed"}])
    runtime = WorkerRuntime(
        FakeRuns(run, Principal("issuer", "subject")),
        FakeCredentials(),
        agent,
        FakeCheckpoints(),
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands[0].approval == {"decision": "approve"}


@pytest.mark.asyncio
@pytest.mark.parametrize("session_kind", list(SessionKind))
@pytest.mark.parametrize("changes", [
    {},
    {"kind": RunKind.RESUME, "pause_payload": {"command": {"type": "answer", "answer": "yes"}}},
    {"kind": RunKind.RESUME, "pause_payload": {
        "command": {"type": "approval", "decisions": [{"type": "approve"}]}}},
], ids=["start", "answer", "approval"])
async def test_command_carries_the_session_kind(changes, session_kind, monkeypatch) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    run = make_run(**changes)
    agent = FakeAgent([{"type": "run_completed"}])
    runtime = WorkerRuntime(
        FakeRuns(run, Principal("issuer", "subject"), session_kind=session_kind),
        FakeCredentials(),
        agent,
        FakeCheckpoints(),
    )

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands[0].session_kind is session_kind


async def test_revoked_teacher_cannot_run_work_queued_before_revocation(monkeypatch):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "")
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"), session_kind=SessionKind.TASK)
    agent = FakeAgent()
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())
    await runtime.execute(run.id, "lease:subject", TRACE)
    assert not agent.commands
    assert runs.run.error_code == "AGENT_ACCESS_DENIED"


@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK])
async def test_usage_after_review_preserves_tokens_from_before_pause(monkeypatch, kind):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    run = make_run(
        kind=RunKind.RESUME, usage=Usage(input_tokens=9, output_tokens=4),
        pause_payload={"command": {"type": "answer", "answer": "yes"}},
    )
    runs = FakeRuns(run, Principal("issuer", "subject"), session_kind=kind)
    agent = FakeAgent([
        {"type": "usage_report", "input_tokens": 5, "output_tokens": 2},
        {"type": "run_completed"},
    ])
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())
    await runtime.execute(run.id, "lease:subject", TRACE)
    assert runs.events[0] == {"type": "usage_report", "input_tokens": 14, "output_tokens": 6}


@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK, SessionKind.CHAT])
async def test_cancel_racing_completed_call_keeps_workspace_usage(monkeypatch, kind):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    run = make_run(
        kind=RunKind.RESUME, usage=Usage(input_tokens=9, output_tokens=4),
        pause_payload={"command": {"type": "answer", "answer": "yes"}},
    )
    runs = FakeRuns(run, Principal("issuer", "subject"), session_kind=kind)

    class CancelDuringModel(FakeAgent):
        async def execute(self, command):
            runs.run = replace(runs.run, cancel_requested=True)
            yield {"type": "usage_report", "input_tokens": 5, "output_tokens": 2}
            yield {"type": "run_completed"}

    runtime = WorkerRuntime(runs, FakeCredentials(), CancelDuringModel(), FakeCheckpoints())
    await runtime.execute(run.id, "lease:subject", TRACE)
    expected = [{"type": "run_cancelled"}]
    if kind is not SessionKind.CHAT:
        expected.insert(0, {"type": "usage_report", "input_tokens": 14, "output_tokens": 6})
    assert runs.events == expected


class LeaseStore:
    def __init__(self, lease: CredentialLease) -> None:
        self.lease = lease
        self.puts = []
        self.deletes = 0

    def key_for(self, principal):
        return CredentialLeaseKey(f"lease:{principal.subject}")

    async def get(self, key):
        return self.lease

    async def put(self, key, lease):
        self.lease = lease
        self.puts.append((key, lease))

    async def delete(self, key):
        self.deletes += 1

    @asynccontextmanager
    async def refresh_lock(self, key):
        yield


class Preflight:
    def __init__(self) -> None:
        self.tokens = []

    async def check(self, token):
        self.tokens.append(token)
        if token == "expired":
            raise McpAuthFailed("expired")


class Exchange:
    def __init__(self) -> None:
        self.calls = 0

    async def exchange(self, subject_token):
        self.calls += 1
        return ExchangedToken(
            access_token="replacement-token",
            expires_at=datetime.now(UTC) + timedelta(minutes=5),
            scopes=frozenset({"mcp"}),
        )


@pytest.mark.asyncio
async def test_mcp_401_forces_one_exchange_before_agent() -> None:
    lease = CredentialLease(
        subject_token="subject-token",
        mcp_token="expired",
        expires_at=datetime.now(UTC) + timedelta(minutes=5),
        scopes=frozenset({"mcp"}),
    )
    store = LeaseStore(lease)
    exchange = Exchange()
    preflight = Preflight()
    resolver = WorkerCredentialResolver(store, exchange, preflight)

    token = await resolver.worker_token(
        "lease-key", retry_exchange_once=True
    )

    assert token == "replacement-token"
    assert exchange.calls == 1
    assert preflight.tokens == ["expired", "replacement-token"]
    assert store.deletes == 1
    assert len(store.puts) == 1


def test_celery_application_uses_ai_queue_and_namespace() -> None:
    from worker.celery_app import celery_app
    from worker.tasks import (
        dispatch_unblocked_sessions,
        execute_run,
        recover_stale_runs,
    )

    assert celery_app.main == "qjudge_ai"
    assert celery_app.conf.task_default_queue == "qjudge-ai"
    assert celery_app.conf.task_routes == {"ai.*": {"queue": "qjudge-ai"}}
    assert celery_app.conf.broker_transport_options["global_keyprefix"] == (
        "qjudge-ai:"
    )
    assert execute_run.name == "ai.execute_run"
    assert recover_stale_runs.name == "ai.recover_stale_runs"
    assert dispatch_unblocked_sessions.name == "ai.dispatch_unblocked_sessions"


@pytest.mark.asyncio
async def test_chat_command_prefixes_prompt_with_page_context() -> None:
    run = make_run()
    runs = FakeRuns(
        run,
        Principal("issuer", "subject"),
        page_context={
            "path": "/classrooms/1/contest/B",
            "segments": [
                {"type": "contest", "label": "期末考", "ids": {"contest_id": "B"}}
            ],
        },
        previous_page_context={
            "path": "/classrooms/1/contest/A",
            "segments": [
                {"type": "contest", "label": "期中考", "ids": {"contest_id": "A"}}
            ],
        },
    )
    agent = FakeAgent()
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())

    await runtime.execute(run.id, "lease:subject", TRACE)

    (command,) = agent.commands
    context, separator, user_text = command.prompt.partition("</page_context>")
    assert separator and context.startswith("<page_context>")
    assert user_text.strip() == runs.prompt
    assert runs.page_context["path"] in context
    current = runs.page_context["segments"][0]
    assert current["label"] in context
    assert all(f"{key}={value}" in context for key, value in current["ids"].items())
    assert runs.previous_page_context["segments"][0]["label"] in context
    assert runs.previous_page_context["path"] not in context


@pytest.mark.asyncio
async def test_chat_command_without_page_context_keeps_prompt() -> None:
    run = make_run()
    runs = FakeRuns(run, Principal("issuer", "subject"))
    agent = FakeAgent()
    runtime = WorkerRuntime(runs, FakeCredentials(), agent, FakeCheckpoints())

    await runtime.execute(run.id, "lease:subject", TRACE)

    assert agent.commands[0].prompt == runs.prompt


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [
    OperationalError("UPDATE runs", {}, RuntimeError("deadlock detected")),
    PoolTimeoutError("connection pool temporarily exhausted"),
])
async def test_heartbeat_database_failure_recovers_and_dispatches_terminal_run(error) -> None:
    run = make_run()
    recovered = asyncio.Event()

    class RecoveringRuns(FakeRuns):
        async def heartbeat(self, run_id, execution_epoch):
            assert run_id == run.id
            assert execution_epoch == 0
            self.heartbeats += 1
            if self.heartbeats == 1:
                raise error
            recovered.set()
            return True

    class WaitingAgent(FakeAgent):
        async def execute(self, command):
            await asyncio.wait_for(recovered.wait(), timeout=0.5)
            yield {"type": "run_completed"}

    runs = RecoveringRuns(run, Principal("issuer", "subject"))
    runtime = WorkerRuntime(
        runs, FakeCredentials(), WaitingAgent(), FakeCheckpoints(),
        heartbeat_seconds=0.001,
    )
    await runtime.execute(run.id, "lease:subject", TRACE)

    assert recovered.is_set()
    assert runs.run.status is RunStatus.COMPLETED
    assert runs.dispatches == [(run.id, "lease:subject", TRACE)]


@pytest.mark.asyncio
async def test_heartbeat_stops_when_execution_epoch_is_rejected() -> None:
    run = make_run()

    class RejectedRuns(FakeRuns):
        async def heartbeat(self, run_id, execution_epoch):
            assert execution_epoch == 7
            self.heartbeats += 1
            return False

    runs = RejectedRuns(run, Principal("issuer", "subject"))
    runtime = WorkerRuntime(
        runs, FakeCredentials(), FakeAgent(), FakeCheckpoints(),
        heartbeat_seconds=0.001,
    )
    await asyncio.wait_for(runtime._heartbeat_loop(run.id, 7, asyncio.Event()), 0.5)
    assert runs.heartbeats == 1
