"""Idempotent run commands with owner scope and post-commit dispatch."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from contextvars import ContextVar, Token
from dataclasses import replace
from typing import Any
from uuid import UUID

from application import agent_policy
from application.approval_decisions import InvalidApprovalDecision, resolve_decisions
from application.credential_service import CredentialService
from domain.agent_access import require_agent_access
from domain.errors import RepositoryConflict
from domain.models import Principal, Run, RunKind, RunStatus, SessionKind
from domain.ports import RunDispatcher, TraceContext, UnitOfWork
from domain.task_manifest import RUN_TASK_MANIFEST, snapshot_task_manifest

_CURRENT_TRACE: ContextVar[TraceContext] = ContextVar(
    "ai_current_trace", default=TraceContext()
)
_PAUSED = frozenset(
    {RunStatus.AWAITING_APPROVAL, RunStatus.AWAITING_USER_ANSWER}
)
_TERMINAL = frozenset(
    {RunStatus.COMPLETED, RunStatus.FAILED, RunStatus.CANCELLED}
)


def current_trace() -> TraceContext:
    return _CURRENT_TRACE.get()


def set_current_trace(trace: TraceContext) -> Token[TraceContext]:
    return _CURRENT_TRACE.set(trace)


def reset_current_trace(token: Token[TraceContext]) -> None:
    _CURRENT_TRACE.reset(token)


class SessionNotFound(LookupError):
    def __init__(self, session_id: UUID) -> None:
        self.session_id = session_id
        super().__init__(f"Session {session_id} was not found")


class RunNotFound(LookupError):
    def __init__(self, run_id: UUID) -> None:
        self.run_id = run_id
        super().__init__(f"Run {run_id} was not found")


class InvalidRunState(ValueError):
    def __init__(self, run_id: UUID, expected: RunStatus, actual: RunStatus) -> None:
        self.run_id = run_id
        self.expected = expected
        self.actual = actual
        super().__init__(
            f"Run {run_id} must be {expected.value}, not {actual.value}"
        )


class RunCancellationRequested(ValueError):
    def __init__(self, run_id: UUID) -> None:
        self.run_id = run_id
        super().__init__(f"Run {run_id} is already being cancelled")


class StaleApproval(ValueError):
    """The decisions answer an earlier pause than the one now waiting."""

    def __init__(self, run_id: UUID) -> None:
        self.run_id = run_id
        super().__init__(f"Run {run_id} is waiting on a different approval request")


class RunService:
    def __init__(
        self,
        uow_factory: Callable[[], UnitOfWork],
        credentials: CredentialService,
        dispatcher: RunDispatcher,
        *,
        trace_provider: Callable[[], TraceContext] = current_trace,
    ) -> None:
        self._uow_factory = uow_factory
        self._credentials = credentials
        self._dispatcher = dispatcher
        self._trace_provider = trace_provider

    async def start(
        self,
        principal: Principal,
        session_id: UUID,
        prompt: str,
        model_id: str,
        idempotency_key: str,
        subject_token: str,
        page_context: dict[str, Any] | None = None,
    ) -> Run:
        lease_key = await self._credentials.ensure_ready(principal, subject_token)
        dispatch_after_commit = False
        try:
            async with self._uow_factory() as uow:
                session = await uow.sessions.get_for_update(principal, session_id)
                if session is None or session.archived_at is not None:
                    raise SessionNotFound(session_id)
                workspace = session.kind in (SessionKind.AGENT, SessionKind.TASK)
                if workspace:
                    require_agent_access(principal)
                existing = await uow.runs.get_by_idempotency_key(
                    session.id, idempotency_key
                )
                if existing is not None:
                    return existing
                if workspace:
                    task = session.kind is SessionKind.TASK
                    await agent_policy.check_budget(uow.session, principal, task=task)
                    # An independent task retains its original role and tool policy
                    # for follow-ups, regardless of the model named by the client.
                    role = session.context["agent_task"]["kind"] if task else "orchestrator"
                    model_id = await asyncio.to_thread(agent_policy.model_for, role)
                run = await uow.runs.create_queued(
                    session.id, model_id, idempotency_key
                )
                metadata = {RUN_TASK_MANIFEST: snapshot_task_manifest(session.context)}
                if session.kind is SessionKind.TASK:
                    # A follow-up can select another question on the same paper,
                    # but must never redirect an existing task to a different exam.
                    original = session.context["agent_task"].get("page_context")
                    bound = next((segment["ids"].get("contest_id")
                                  for segment in (original or {}).get("segments", [])
                                  if segment["type"] == "contest"), None)
                    if bound and not any(
                        segment["type"] == "contest" and segment["ids"].get("contest_id") == bound
                        for segment in (page_context or {}).get("segments", [])
                    ):
                        page_context = original
                if page_context:
                    metadata["page_context"] = page_context
                await uow.messages.append_pair(
                    session,
                    run.id,
                    prompt,
                    metadata=metadata,
                )
                has_active_run = await uow.runs.has_blocking_run(
                    session.id, excluding=run.id
                )
                oldest_queued = await uow.runs.oldest_queued(session.id)
                dispatch_after_commit = (
                    not has_active_run
                    and oldest_queued is not None
                    and oldest_queued.id == run.id
                )
        except RepositoryConflict:
            # The unique constraint is authoritative if another process won a
            # race despite application-level locking.
            async with self._uow_factory() as uow:
                session = await uow.sessions.get_for_update(principal, session_id)
                if session is None:
                    raise SessionNotFound(session_id)
                existing = await uow.runs.get_by_idempotency_key(
                    session.id, idempotency_key
                )
                if existing is None:
                    raise
                return existing

        if dispatch_after_commit:
            await self._dispatcher.dispatch(
                run.id, lease_key.value, self._trace_provider()
            )
        return run

    async def find_by_idempotency_key(
        self, principal: Principal, session_id: UUID, idempotency_key: str
    ) -> Run | None:
        async with self._uow_factory() as uow:
            session = await uow.sessions.get_for_owner(principal, session_id)
            if session is None:
                return None
            if session.kind in (SessionKind.AGENT, SessionKind.TASK):
                require_agent_access(principal)
            return await uow.runs.get_by_idempotency_key(session.id, idempotency_key)

    async def get(self, principal: Principal, run_id: UUID) -> Run:
        async with self._uow_factory() as uow:
            run = await uow.runs.get_for_owner(principal, run_id)
            if run is None:
                raise RunNotFound(run_id)
            return run

    async def cancel(self, principal: Principal, run_id: UUID) -> Run:
        repair_after_commit = False
        async with self._uow_factory() as uow:
            run = await uow.runs.get_for_update(principal, run_id)
            if run is None:
                raise RunNotFound(run_id)
            if run.status in _TERMINAL or run.cancel_requested:
                return run

            if run.status is RunStatus.QUEUED:
                updated = replace(
                    run,
                    status=RunStatus.CANCELLED,
                    cancel_requested=True,
                )
            else:
                updated = replace(run, cancel_requested=True)
                repair_after_commit = run.status in _PAUSED
            updated = await uow.runs.update(updated)

        if repair_after_commit:
            await self._dispatcher.dispatch(
                run_id, None, self._trace_provider()
            )
        return updated

    async def approve(
        self,
        principal: Principal,
        run_id: UUID,
        decision: str | None,
        subject_token: str,
        *,
        decisions: list[dict[str, Any]] | None = None,
        pause_sequence: int | None = None,
    ) -> Run:
        """Resume with one decision for every call, or with one per call.

        ``pause_sequence`` is the sequence of the ``awaiting_approval`` event
        that ``decisions`` answer.
        """
        if (decision is None) == (decisions is None):
            raise InvalidApprovalDecision("Send either decision or decisions")
        if (decisions is None) != (pause_sequence is None):
            raise InvalidApprovalDecision("pause_sequence belongs with decisions")
        command: dict[str, Any] = {"type": "approval"}
        if decision is not None:
            command["decision"] = decision
        return await self._resume(
            principal,
            run_id,
            expected=RunStatus.AWAITING_APPROVAL,
            command=command,
            subject_token=subject_token,
            decisions=decisions,
            pause_sequence=pause_sequence,
        )

    async def answer(
        self,
        principal: Principal,
        run_id: UUID,
        answer: str,
        subject_token: str,
        *,
        pause_sequence: int | None = None,
    ) -> Run:
        return await self._resume(
            principal,
            run_id,
            expected=RunStatus.AWAITING_USER_ANSWER,
            command={"type": "answer", "answer": answer},
            pause_sequence=pause_sequence,
            subject_token=subject_token,
        )

    async def dispatch_next_after_terminal(
        self,
        run_id: UUID,
        credential_lease_key: str,
        trace_context: TraceContext | None = None,
    ) -> Run | None:
        """Dispatch the oldest unblocked successor after terminal commit.

        The Worker calls this only after persisting the terminal event. The
        current run's owner-scoped lease key remains valid for its same-session
        successor; cancel-repair without a key is reconciled by the Worker path.
        """
        async with self._uow_factory() as uow:
            queued = await uow.runs.oldest_queued_after_terminal(run_id)
        if queued is None:
            return None
        await self._dispatcher.dispatch(
            queued.id,
            credential_lease_key,
            trace_context or self._trace_provider(),
        )
        return queued

    async def _resume(
        self,
        principal: Principal,
        run_id: UUID,
        *,
        expected: RunStatus,
        command: dict[str, Any],
        subject_token: str,
        decisions: list[dict[str, Any]] | None = None,
        pause_sequence: int | None = None,
    ) -> Run:
        # Readiness is deliberately established before the transaction that
        # mutates HITL state. A failed probe leaves the pause untouched.
        lease_key = await self._credentials.ensure_ready(principal, subject_token)
        async with self._uow_factory() as uow:
            run = await uow.runs.get_for_update(principal, run_id)
            if run is None:
                raise RunNotFound(run_id)
            if run.status is not expected:
                raise InvalidRunState(run_id, expected, run.status)
            if run.cancel_requested:
                raise RunCancellationRequested(run_id)
            session = await uow.sessions.get_for_owner(principal, run.session_id)
            if session is None:
                raise SessionNotFound(run.session_id)
            if session.kind in (SessionKind.AGENT, SessionKind.TASK):
                # A review resumes a run already admitted against the budget.
                require_agent_access(principal)
                if expected is RunStatus.AWAITING_APPROVAL and (not decisions or pause_sequence is None):
                    # The legacy chat verdict is unversioned and applies to every
                    # write. Workspace teachers review a specific set of changes.
                    raise InvalidApprovalDecision("Workspace approvals require decisions and pause_sequence")
            # A delayed reply from a second device must not answer a newer question.
            if pause_sequence is not None and pause_sequence != run.last_sequence:
                raise StaleApproval(run_id)
            if decisions is not None:
                resolved = resolve_decisions(
                    run.pause_payload.get("action_requests", []), decisions
                )
                command = {**command, "decisions": resolved}
                await uow.messages.record_decisions(
                    run_id,
                    [
                        {key: item[key] for key in ("type", "message") if key in item}
                        for item in resolved
                    ],
                )
            updated = await uow.runs.update(
                replace(
                    run,
                    status=RunStatus.QUEUED,
                    kind=RunKind.RESUME,
                    pause_payload={**run.pause_payload, "command": command},
                )
            )

        await self._dispatcher.dispatch(
            run_id, lease_key.value, self._trace_provider()
        )
        return updated
