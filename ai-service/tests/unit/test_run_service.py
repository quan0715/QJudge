"""Run command behavior independent of SQLAlchemy and Celery."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest

from application import agent_policy
from application.approval_decisions import InvalidApprovalDecision
from application.run_service import (
    InvalidRunState,
    RunCancellationRequested,
    RunNotFound,
    RunService,
    SessionNotFound,
    StaleApproval,
)
from domain.agent_access import AgentAccessDenied
from domain.models import Principal, Run, RunKind, RunStatus, Session, SessionKind
from domain.ports import CredentialLeaseKey, McpUnavailable, TraceContext
from infrastructure.queue.celery_dispatcher import CeleryRunDispatcher


class FakeCredentialService:
    def __init__(self) -> None:
        self.error: Exception | None = None
        self.calls: list[tuple[Principal, str]] = []

    async def ensure_ready(
        self, principal: Principal, subject_token: str
    ) -> CredentialLeaseKey:
        self.calls.append((principal, subject_token))
        if self.error is not None:
            raise self.error
        return CredentialLeaseKey(f"lease:{principal.subject}")


class FakeSessionRepository:
    def __init__(self, sessions: dict[UUID, Session]) -> None:
        self.sessions = sessions

    async def get_for_update(
        self, principal: Principal, session_id: UUID
    ) -> Session | None:
        session = self.sessions.get(session_id)
        return session if session is not None and session.owner == principal else None

    async def get_for_owner(
        self, principal: Principal, session_id: UUID
    ) -> Session | None:
        return await self.get_for_update(principal, session_id)


class FakeRunRepository:
    def __init__(self, runs: dict[UUID, Run], idempotency: dict[tuple[UUID, str], UUID]) -> None:
        self.runs = runs
        self.idempotency = idempotency

    async def get_by_idempotency_key(
        self, session_id: UUID, idempotency_key: str
    ) -> Run | None:
        run_id = self.idempotency.get((session_id, idempotency_key))
        return self.runs.get(run_id) if run_id is not None else None

    async def create_queued(
        self, session_id: UUID, model_id: str, idempotency_key: str
    ) -> Run:
        run = Run(
            id=uuid4(),
            session_id=session_id,
            status=RunStatus.QUEUED,
            kind=RunKind.CHAT,
            model_id=model_id,
        )
        self.runs[run.id] = run
        self.idempotency[(session_id, idempotency_key)] = run.id
        return run

    async def has_blocking_run(self, session_id: UUID, excluding: UUID) -> bool:
        return any(
            run.session_id == session_id
            and run.id != excluding
            and run.status
            in {
                RunStatus.RUNNING,
                RunStatus.AWAITING_APPROVAL,
                RunStatus.AWAITING_USER_ANSWER,
            }
            for run in self.runs.values()
        )

    async def oldest_queued(
        self, session_id: UUID, excluding: UUID | None = None
    ) -> Run | None:
        return next(
            (
                run
                for run in self.runs.values()
                if run.session_id == session_id
                and run.status is RunStatus.QUEUED
                and run.id != excluding
            ),
            None,
        )

    async def get_for_owner(
        self, principal: Principal, run_id: UUID
    ) -> Run | None:
        run = self.runs.get(run_id)
        if run is None:
            return None
        session = self.sessions[run.session_id]
        return run if session.owner == principal else None

    async def get_for_update(
        self, principal: Principal, run_id: UUID
    ) -> Run | None:
        return await self.get_for_owner(principal, run_id)

    async def update(self, run: Run) -> Run:
        self.runs[run.id] = run
        return run

    async def oldest_queued_after_terminal(self, run_id: UUID) -> Run | None:
        terminal = self.runs.get(run_id)
        if terminal is None or terminal.status not in {
            RunStatus.COMPLETED,
            RunStatus.FAILED,
            RunStatus.CANCELLED,
        }:
            return None
        candidates = [
            run
            for run in self.runs.values()
            if run.session_id == terminal.session_id
            and run.status is RunStatus.QUEUED
        ]
        return candidates[0] if candidates else None


class FakeMessageRepository:
    def __init__(self) -> None:
        self.pairs: list[tuple[UUID, UUID, str]] = []
        self.metadata: list[dict[str, Any] | None] = []
        self.decisions: list[tuple[UUID, list[dict[str, Any]]]] = []

    async def append_pair(
        self,
        session: Session,
        run_id: UUID,
        prompt: str,
        metadata: dict[str, Any] | None = None,
    ) -> tuple[Any, Any]:
        self.pairs.append((session.id, run_id, prompt))
        self.metadata.append(metadata)
        return object(), object()

    async def record_decisions(
        self, run_id: UUID, decisions: list[dict[str, Any]]
    ) -> None:
        self.decisions.append((run_id, decisions))


class FakeUnitOfWork:
    def __init__(self, state: "FakeState") -> None:
        self.state = state
        self.session = object()
        self.sessions = FakeSessionRepository(state.sessions)
        self.runs = FakeRunRepository(state.runs, state.idempotency)
        self.runs.sessions = state.sessions
        self.messages = state.messages

    async def __aenter__(self) -> "FakeUnitOfWork":
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        if exc_type is None:
            self.state.commits += 1


class FakeState:
    def __init__(self) -> None:
        self.sessions: dict[UUID, Session] = {}
        self.runs: dict[UUID, Run] = {}
        self.idempotency: dict[tuple[UUID, str], UUID] = {}
        self.messages = FakeMessageRepository()
        self.commits = 0


class RecordingDispatcher:
    def __init__(self, state: FakeState) -> None:
        self.state = state
        self.calls: list[tuple[UUID, str | None, TraceContext]] = []
        self.commit_counts: list[int] = []

    @property
    def run_ids(self) -> list[UUID]:
        return [call[0] for call in self.calls]

    async def dispatch(
        self,
        run_id: UUID,
        credential_lease_key: str | None,
        trace_context: TraceContext,
    ) -> None:
        self.calls.append((run_id, credential_lease_key, trace_context))
        self.commit_counts.append(self.state.commits)


@pytest.fixture
def principal() -> Principal:
    return Principal(issuer="https://issuer.test", subject="teacher-1")


@pytest.fixture
def state(principal: Principal) -> FakeState:
    value = FakeState()
    session = Session(id=uuid4(), owner=principal, title="Chat", context={})
    value.sessions[session.id] = session
    return value


@pytest.fixture
def credential_service() -> FakeCredentialService:
    return FakeCredentialService()


@pytest.fixture
def run_service(state: FakeState, credential_service: FakeCredentialService) -> RunService:
    dispatcher = RecordingDispatcher(state)
    service = RunService(
        lambda: FakeUnitOfWork(state),
        credential_service,
        dispatcher,
        trace_provider=lambda: TraceContext(request_id="request-1", traceparent=None),
    )
    service.dispatcher = dispatcher
    return service


@pytest.mark.parametrize(("kind", "role"), [
    (SessionKind.AGENT, "orchestrator"), (SessionKind.TASK, "revise"),
])
async def test_workspace_follow_up_reuses_role_and_keeps_server_tool_policy(
    run_service, principal, state, monkeypatch, kind, role,
):
    manifest = {"tool_policy": {"qjudge_exam": {"deny_actions": ["create"]}}}
    session = replace(
        next(iter(state.sessions.values())), kind=kind,
        context={"agent_task": {"kind": "revise"}, "task_manifest": manifest},
    )
    state.sessions[session.id] = session
    args = (principal, session.id, "追問", "client-selected", "key", "token")
    monkeypatch.setenv("AI_AGENT_TEACHERS", "")
    with pytest.raises(AgentAccessDenied):
        await run_service.start(*args)
    assert not state.runs

    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    budget = AsyncMock()
    monkeypatch.setattr(agent_policy, "check_budget", budget)
    monkeypatch.setattr(agent_policy, "model_for", lambda role: f"selected-{role}")
    run = await run_service.start(*args)
    assert run.model_id == f"selected-{role}"
    assert state.messages.metadata == [{"_run_task_manifest": manifest}]
    assert await run_service.start(*args) == run
    budget.assert_awaited_once()
    assert budget.await_args.kwargs == {"task": kind is SessionKind.TASK}


async def test_task_followup_does_not_change_bound_paper_or_model(run_service, principal, state, monkeypatch):
    original = {"path": "/agent", "segments": [
        {"type": "contest", "label": "期中考", "ids": {"contest_id": "c1"}},
    ]}
    manifest = {"task_type": "agent.revise", "tool_policy": {"task_scope": {"contest_id": "c1"}}}
    session = replace(
        next(iter(state.sessions.values())), kind=SessionKind.TASK, context={
            "agent_task": {"kind": "revise", "page_context": original}, "task_manifest": manifest,
        },
    )
    state.sessions[session.id] = session
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    monkeypatch.setattr(agent_policy, "check_budget", AsyncMock())
    monkeypatch.setattr(agent_policy, "model_for", lambda role: f"selected-{role}")
    other = {"path": "/agent", "segments": [
        {"type": "contest", "label": "別卷", "ids": {"contest_id": "other"}},
    ]}
    run = await run_service.start(principal, session.id, "追問", "client-picked", "k", "t", page_context=other)
    assert run.model_id == "selected-revise"
    assert state.messages.metadata == [{"page_context": original, "_run_task_manifest": manifest}]


async def test_duplicate_idempotency_key_returns_the_same_run(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    credential_service: FakeCredentialService,
) -> None:
    session = next(iter(state.sessions.values()))
    first = await run_service.start(
        principal, session.id, "hello", "deepseek-flash", "same-key", "ai-token"
    )
    second = await run_service.start(
        principal, session.id, "hello", "deepseek-flash", "same-key", "ai-token"
    )

    assert second.id == first.id
    assert run_service.dispatcher.run_ids == [first.id]
    assert state.messages.pairs == [(session.id, first.id, "hello")]
    assert len(credential_service.calls) == 2
    assert run_service.dispatcher.commit_counts == [1]


async def test_find_by_idempotency_key_is_owner_scoped(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    run = await run_service.start(
        principal, session.id, "hello", "deepseek-flash", "same-key", "ai-token"
    )

    assert (
        await run_service.find_by_idempotency_key(principal, session.id, "same-key")
    ).id == run.id
    assert await run_service.find_by_idempotency_key(principal, session.id, "other") is None
    stranger = Principal("issuer", "someone-else")
    assert await run_service.find_by_idempotency_key(stranger, session.id, "same-key") is None


async def test_second_run_stays_queued_while_session_has_a_blocker(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    first = await run_service.start(
        principal, session.id, "one", "deepseek-flash", "key-1", "token"
    )
    state.runs[first.id] = replace(first, status=RunStatus.RUNNING)

    second = await run_service.start(
        principal, session.id, "two", "deepseek-flash", "key-2", "token"
    )

    assert second.status is RunStatus.QUEUED
    assert run_service.dispatcher.run_ids == [first.id]


async def test_failed_answer_preflight_leaves_paused_run_unchanged(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    credential_service: FakeCredentialService,
) -> None:
    session = next(iter(state.sessions.values()))
    paused = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.AWAITING_USER_ANSWER,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
        pause_payload={"question": "Continue?"},
    )
    state.runs[paused.id] = paused
    credential_service.error = McpUnavailable("offline")

    with pytest.raises(McpUnavailable):
        await run_service.answer(principal, paused.id, "yes", "token")

    assert (await run_service.get(principal, paused.id)).status is RunStatus.AWAITING_USER_ANSWER
    assert run_service.dispatcher.calls == []


async def test_failed_start_preflight_creates_no_run_or_messages(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    credential_service: FakeCredentialService,
) -> None:
    session = next(iter(state.sessions.values()))
    credential_service.error = McpUnavailable("offline")

    with pytest.raises(McpUnavailable):
        await run_service.start(
            principal,
            session.id,
            "never accepted",
            "deepseek-flash",
            "offline",
            "token",
        )

    assert state.runs == {}
    assert state.messages.pairs == []
    assert state.commits == 0


async def test_start_is_refused_on_an_archived_session(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    state.sessions[session.id] = replace(session, archived_at=datetime.now(UTC))

    with pytest.raises(SessionNotFound):
        await run_service.start(
            principal, session.id, "hello", "deepseek-flash", "key-1", "token"
        )

    assert state.runs == {}
    assert state.messages.pairs == []
    assert run_service.dispatcher.calls == []


async def test_earlier_question_cannot_resume_a_new_pause(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    paused = Run(
        id=uuid4(), session_id=session.id, status=RunStatus.AWAITING_USER_ANSWER,
        kind=RunKind.CHAT, model_id="example", last_sequence=19,
        pause_payload={"question": "Which question?"},
    )
    state.runs[paused.id] = paused
    with pytest.raises(StaleApproval):
        await run_service.answer(principal, paused.id, "old", "token", pause_sequence=12)
    assert state.runs[paused.id] == paused
    assert not run_service.dispatcher.calls
    resumed = await run_service.answer(principal, paused.id, "Q2", "token", pause_sequence=paused.last_sequence)
    assert resumed.status is RunStatus.QUEUED
    assert resumed.pause_payload["command"] == {"type": "answer", "answer": "Q2"}


async def test_approve_and_answer_resume_the_same_run_after_preflight(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    approval = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.AWAITING_APPROVAL,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
        pause_payload={"action_requests": [{"name": "write"}]},
    )
    answer = replace(
        approval,
        id=uuid4(),
        status=RunStatus.AWAITING_USER_ANSWER,
        pause_payload={"question": "Name?"},
    )
    state.runs.update({approval.id: approval, answer.id: answer})

    approved = await run_service.approve(
        principal, approval.id, "approve", "token-a"
    )
    answered = await run_service.answer(principal, answer.id, "Quan", "token-b")

    assert approved.id == approval.id and approved.kind is RunKind.RESUME
    assert approved.status is RunStatus.QUEUED
    assert approved.pause_payload["command"] == {
        "type": "approval",
        "decision": "approve",
    }
    assert answered.id == answer.id and answered.kind is RunKind.RESUME
    assert answered.status is RunStatus.QUEUED
    assert answered.pause_payload["command"] == {
        "type": "answer",
        "answer": "Quan",
    }
    assert run_service.dispatcher.run_ids == [approval.id, answer.id]


UPDATE_REQUEST = {
    "name": "qjudge_exam",
    "args": {"action": "update", "contest_id": "c1", "question_id": "q1", "score": 10},
}


def pause_for_approval(state: FakeState, *action_requests: dict[str, Any]) -> Run:
    session = next(iter(state.sessions.values()))
    paused = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.AWAITING_APPROVAL,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
        last_sequence=7,
        pause_payload={"action_requests": list(action_requests)},
    )
    state.runs[paused.id] = paused
    return paused


@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK])
@pytest.mark.parametrize("verdict", ["approve", "reject"])
async def test_workspace_requires_a_current_decision_for_each_write(
    run_service, principal, state, monkeypatch, kind, verdict,
):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    session = next(iter(state.sessions.values()))
    state.sessions[session.id] = replace(session, kind=kind)
    request = (
        {"name": "qjudge_contest_manager", "args": {"action": "create", "name": "期中考"}}
        if kind is SessionKind.AGENT else UPDATE_REQUEST
    )
    paused = pause_for_approval(state, request)
    decisions = [{"type": verdict}]
    with pytest.raises(InvalidApprovalDecision):
        await run_service.approve(principal, paused.id, verdict, "token")
    with pytest.raises(StaleApproval):
        await run_service.approve(
            principal, paused.id, None, "token", decisions=decisions, pause_sequence=6
        )
    assert state.runs[paused.id] == paused
    assert not state.messages.decisions and not run_service.dispatcher.calls

    updated = await run_service.approve(
        principal, paused.id, None, "token", decisions=decisions, pause_sequence=7
    )
    assert updated.pause_payload["command"] == {"type": "approval", "decisions": decisions}
    assert state.messages.decisions == [(paused.id, decisions)]
    assert run_service.dispatcher.run_ids == [paused.id]


async def test_decisions_are_stored_and_recorded_before_dispatch(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    paused = pause_for_approval(state, UPDATE_REQUEST, UPDATE_REQUEST, UPDATE_REQUEST)
    edited_args = {**UPDATE_REQUEST["args"], "score": 6}

    updated = await run_service.approve(
        principal,
        paused.id,
        None,
        "token",
        decisions=[
            {"type": "approve"},
            {"type": "edit", "args": edited_args},
            {"type": "reject", "message": "Harder options"},
        ],
        pause_sequence=7,
    )

    assert updated.status is RunStatus.QUEUED and updated.kind is RunKind.RESUME
    assert updated.pause_payload["command"] == {
        "type": "approval",
        "decisions": [
            {"type": "approve"},
            {
                "type": "edit",
                "edited_action": {"name": "qjudge_exam", "args": edited_args},
            },
            {"type": "reject", "message": "Harder options"},
        ],
    }
    assert state.messages.decisions == [
        (
            paused.id,
            [
                {"type": "approve"},
                {"type": "edit"},
                {"type": "reject", "message": "Harder options"},
            ],
        )
    ]
    assert state.messages.pairs == []
    assert run_service.dispatcher.run_ids == [paused.id]
    assert run_service.dispatcher.commit_counts == [1]


@pytest.mark.parametrize(
    "decisions",
    [
        [],
        [{"type": "approve"}, {"type": "approve"}],
        [{"type": "edit", "args": {**UPDATE_REQUEST["args"], "question_id": "q2"}}],
    ],
)
async def test_invalid_decisions_leave_the_run_paused(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    decisions: list[dict[str, Any]],
) -> None:
    paused = pause_for_approval(state, UPDATE_REQUEST)

    with pytest.raises(InvalidApprovalDecision):
        await run_service.approve(
            principal,
            paused.id,
            None,
            "token",
            decisions=decisions,
            pause_sequence=7,
        )

    assert state.runs[paused.id] == paused
    assert state.messages.decisions == []
    assert state.commits == 0
    assert run_service.dispatcher.calls == []


async def test_grade_handling_from_the_model_needs_an_edit_in_the_new_form_only(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    request = {
        **UPDATE_REQUEST,
        "args": {**UPDATE_REQUEST["args"], "existing_grades_action": "regrade"},
    }
    paused = pause_for_approval(state, request)

    with pytest.raises(InvalidApprovalDecision):
        await run_service.approve(
            principal,
            paused.id,
            None,
            "token",
            decisions=[{"type": "approve"}],
            pause_sequence=7,
        )

    assert state.runs[paused.id] == paused
    assert state.messages.decisions == []
    assert state.commits == 0
    assert run_service.dispatcher.calls == []

    updated = await run_service.approve(principal, paused.id, "approve", "token")

    assert updated.pause_payload["command"] == {
        "type": "approval",
        "decision": "approve",
    }
    assert run_service.dispatcher.run_ids == [paused.id]


@pytest.mark.parametrize("pause_sequence", [6, 8])
async def test_decisions_for_another_pause_are_refused(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    pause_sequence: int,
) -> None:
    paused = pause_for_approval(state, UPDATE_REQUEST)

    with pytest.raises(StaleApproval):
        await run_service.approve(
            principal,
            paused.id,
            None,
            "token",
            decisions=[{"type": "approve"}],
            pause_sequence=pause_sequence,
        )

    assert state.runs[paused.id] == paused
    assert state.messages.decisions == []
    assert state.commits == 0
    assert run_service.dispatcher.calls == []


@pytest.mark.parametrize(
    ("decision", "decisions", "pause_sequence"),
    [
        (None, None, None),
        (None, None, 7),
        ("approve", None, 7),
        ("approve", [{"type": "reject"}], 7),
        (None, [{"type": "reject"}], None),
    ],
)
async def test_approve_takes_exactly_one_complete_form(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    decision: str | None,
    decisions: list[dict[str, Any]] | None,
    pause_sequence: int | None,
) -> None:
    paused = pause_for_approval(state, UPDATE_REQUEST)

    with pytest.raises(InvalidApprovalDecision):
        await run_service.approve(
            principal,
            paused.id,
            decision,
            "token",
            decisions=decisions,
            pause_sequence=pause_sequence,
        )

    assert state.runs[paused.id] == paused


async def test_single_decision_is_not_recorded(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    paused = pause_for_approval(state, UPDATE_REQUEST)

    await run_service.approve(principal, paused.id, "reject", "token")

    assert state.messages.decisions == []


async def test_paused_cancel_dispatches_repair_once_without_credentials(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    credential_service: FakeCredentialService,
) -> None:
    session = next(iter(state.sessions.values()))
    paused = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.AWAITING_USER_ANSWER,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    state.runs[paused.id] = paused

    first = await run_service.cancel(principal, paused.id)
    second = await run_service.cancel(principal, paused.id)

    assert first.cancel_requested and second.cancel_requested
    assert first.status is RunStatus.AWAITING_USER_ANSWER
    assert run_service.dispatcher.run_ids == [paused.id]
    assert run_service.dispatcher.calls[0][1] is None
    assert credential_service.calls == []


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        (RunStatus.QUEUED, RunStatus.CANCELLED),
        (RunStatus.RUNNING, RunStatus.RUNNING),
    ],
)
async def test_cancel_marks_queued_or_running_without_new_dispatch(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    source: RunStatus,
    expected: RunStatus,
) -> None:
    session = next(iter(state.sessions.values()))
    run = Run(
        id=uuid4(),
        session_id=session.id,
        status=source,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    state.runs[run.id] = run

    cancelled = await run_service.cancel(principal, run.id)

    assert cancelled.status is expected
    assert cancelled.cancel_requested
    assert run_service.dispatcher.calls == []


async def test_cancel_race_cannot_be_resurrected_by_answer(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    paused = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.AWAITING_USER_ANSWER,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
        cancel_requested=True,
    )
    state.runs[paused.id] = paused

    with pytest.raises(RunCancellationRequested):
        await run_service.answer(principal, paused.id, "too late", "token")

    assert state.runs[paused.id] == paused
    assert run_service.dispatcher.calls == []


async def test_get_is_owner_scoped_and_never_checks_mcp(
    run_service: RunService,
    principal: Principal,
    state: FakeState,
    credential_service: FakeCredentialService,
) -> None:
    session = next(iter(state.sessions.values()))
    run = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.RUNNING,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    state.runs[run.id] = run

    assert await run_service.get(principal, run.id) == run
    with pytest.raises(RunNotFound):
        await run_service.get(replace(principal, subject="other"), run.id)
    assert credential_service.calls == []


async def test_invalid_resume_state_does_not_mutate_run(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    run = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.RUNNING,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    state.runs[run.id] = run

    with pytest.raises(InvalidRunState):
        await run_service.answer(principal, run.id, "late", "token")
    assert state.runs[run.id] == run


async def test_terminal_handoff_dispatches_oldest_queued_after_commit(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    terminal = Run(
        id=uuid4(),
        session_id=session.id,
        status=RunStatus.COMPLETED,
        kind=RunKind.CHAT,
        model_id="deepseek-flash",
    )
    queued = replace(terminal, id=uuid4(), status=RunStatus.QUEUED)
    state.runs.update({terminal.id: terminal, queued.id: queued})

    selected = await run_service.dispatch_next_after_terminal(
        terminal.id, "lease:teacher-1"
    )

    assert selected == queued
    assert run_service.dispatcher.calls[0][0:2] == (
        queued.id,
        "lease:teacher-1",
    )
    assert run_service.dispatcher.commit_counts == [1]


class FakeCeleryApp:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def send_task(self, name: str, **kwargs: Any) -> None:
        self.calls.append({"name": name, **kwargs})


async def test_celery_dispatcher_uses_run_id_as_task_id_and_propagates_trace() -> None:
    app = FakeCeleryApp()
    dispatcher = CeleryRunDispatcher(app)
    run_id = uuid4()

    await dispatcher.dispatch(
        run_id,
        "lease-key",
        TraceContext(request_id="req-1", traceparent="00-trace-parent"),
    )

    assert app.calls == [
        {
            "name": "ai.execute_run",
            "task_id": str(run_id),
            "kwargs": {
                "run_id": str(run_id),
                "credential_lease_key": "lease-key",
                "trace_context": {
                    "request_id": "req-1",
                    "traceparent": "00-trace-parent",
                },
            },
        }
    ]


PAGE_CONTEXT = {
    "path": "/classrooms/12",
    "segments": [{"type": "classroom", "label": "資工一甲", "ids": {"classroom_id": "12"}}],
}


async def test_start_stores_page_context_on_the_user_message(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    await run_service.start(
        principal,
        session.id,
        "hello",
        "deepseek-flash",
        "with-page",
        "ai-token",
        page_context=PAGE_CONTEXT,
    )

    assert state.messages.pairs[0][2] == "hello"
    assert state.messages.metadata == [{"page_context": PAGE_CONTEXT, "_run_task_manifest": {}}]


async def test_start_without_task_binds_unrestricted_run(
    run_service: RunService, principal: Principal, state: FakeState
) -> None:
    session = next(iter(state.sessions.values()))
    await run_service.start(
        principal, session.id,
        "Discuss this old CLI prompt: - 這是 blind grading： `grade.csv` 已由 QJudge Paper CLI 建立",
        "deepseek-flash", "no-page", "ai-token",
    )

    assert state.messages.metadata == [{"_run_task_manifest": {}}]
