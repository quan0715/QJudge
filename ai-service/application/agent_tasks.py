"""Independent, owner-scoped work delegated by the main assistant."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid5

from application.agent_session_service import MESSAGE_PAGE_SIZE
from application.run_service import InvalidRunState, current_trace
from application.session_service import SessionBusy, SessionNotFound
from domain.agent_access import require_agent_access
from domain.models import AgentSessionDetail, Message, Principal, RunStatus, Session, SessionKind
from domain.ports import McpAuthFailed, TraceContext
from domain.task_manifest import RUN_TASK_MANIFEST, snapshot_task_manifest

logger = logging.getLogger(__name__)
_LABELS = {
    "generate": "出題", "revise": "改題", "verify": "檢查考卷",
    "translate": "翻譯", "grade": "批改建議", "analyze": "考後分析",
}
KINDS = frozenset(_LABELS)
_TASK_CONTEXT = re.compile(
    r"[\r\n]|(?:目標考卷|目標考試|目標教室)\s*[：:]|(?:contest|question|classroom|session|run)_id"
    r"|[a-f0-9]{8}-[a-f0-9]{4}-", re.I,
)


def task_title(kind: str, instruction: str) -> str:
    # Older titles flattened the context lines into a single string.
    title = _TASK_CONTEXT.split(instruction.strip(), maxsplit=1)[0].strip(" *#，,。:：([（\u0060")
    return title[:48] or _LABELS.get(kind, "考試")


def _display_messages(session: Session, messages: list[Message]) -> list[Message]:
    """Keep the worker's brief out of the teacher's chat, including on retry."""
    title = task_title(session.context["agent_task"]["kind"], session.title)
    return [
        replace(m, content=title)
        if m.role == "user" and (m.ordinal == 1 or m.metadata.get("delegated_brief")) else m
        for m in messages
    ]


@dataclass(frozen=True, slots=True)
class AgentTask:
    session_id: UUID
    run_id: UUID
    kind: str
    title: str
    status: RunStatus
    model_id: str
    created_at: datetime
    updated_at: datetime
    page_context: dict[str, Any] | None = None
    summary: str = ""
    error_code: str | None = None
    parent_session_id: UUID | None = None
    parent_run_id: UUID | None = None
    result_text: str | None = None
    result_truncated: bool = False
    pending_question: dict[str, Any] | None = None


class InvalidTaskTarget(ValueError):
    pass


def _selected_contest(page_context):
    segments = (page_context or {}).get("segments", [])
    return next((s["ids"].get("contest_id") for s in segments if s["type"] == "contest"), None)


def task_context(kind, parent_session_id, parent_run_id, page_context, fingerprint, target=None):
    """Tasks may propose exam changes. Never publish or apply grades in this channel."""
    from infrastructure.agent.approval_policy import WRITE_ACTIONS

    permitted = {
        "generate": {"create", "batch_create"},
        "revise": {"update"},
        "translate": {"update"},
    }.get(kind, set())
    policy = {
        name: {"deny_actions": sorted(actions - (permitted if name == "qjudge_exam" else set()))}
        for name, actions in WRITE_ACTIONS.items()
    }
    # Classroom gradebooks and individual submissions have no exam-scoped
    # access path here. Paper workers use the reduced qjudge_grading view.
    policy["qjudge_results"] = {"deny_actions": ["gradebook", "get_submission"]}
    if kind not in {"grade", "analyze"}:
        policy["qjudge_results"]["deny_actions"].extend(["standings", "list_submissions"])
        policy["qjudge_grading"]["deny_actions"].extend(["list_answers", "question_detail", "dashboard"])
    # Pin the selected exam in the original run manifest so neither an edited
    # approval nor a later change to the teacher's workspace can switch papers.
    policy["task_scope"] = {"contest_id": _selected_contest(page_context) or target, "kind": kind}
    if kind == "verify":
        policy["task_scope"]["direct_verify"] = True
    return {
        "agent_task": {
            "kind": kind, "parent_session_id": str(parent_session_id),
            "parent_run_id": str(parent_run_id),
            "page_context": page_context, "fingerprint": fingerprint,
        },
        "task_manifest": {"task_type": f"agent.{kind}", "tool_policy": policy},
    }


def _key(parts) -> UUID:
    # Stable retry identity, never used for authorization.
    return uuid5(NAMESPACE_URL, json.dumps(parts, ensure_ascii=False, sort_keys=True))


class AgentTaskService:
    def __init__(self, uow_factory: Callable, credentials, dispatcher):
        self._uow_factory = uow_factory
        self._credentials = credentials
        self._dispatcher = dispatcher

    async def list_tasks(
        self, principal: Principal, *, results_since: datetime | None = None,
    ) -> list[AgentTask]:
        async with self._uow_factory() as uow:
            return await uow.sessions.agent_tasks(principal, include_results=True, results_since=results_since)

    @staticmethod
    async def _task(uow, principal, session_id, *, lock=False):
        lookup = uow.sessions.get_for_update if lock else uow.sessions.get_for_owner
        session = await lookup(principal, session_id)
        if not session or session.kind != SessionKind.TASK or session.archived_at is not None:
            raise SessionNotFound(session_id)
        return session

    async def detail(self, principal: Principal, session_id: UUID) -> AgentSessionDetail:
        async with self._uow_factory() as uow:
            session = await self._task(uow, principal, session_id)
            active = await uow.runs.active_for_session(session.id)
            messages = await uow.messages.list_page(session.id, before=None, limit=MESSAGE_PAGE_SIZE)
            return AgentSessionDetail(session, _display_messages(session, messages), active)

    async def messages_before(self, principal, session_id, before) -> list[Message]:
        async with self._uow_factory() as uow:
            session = await self._task(uow, principal, session_id)
            messages = await uow.messages.list_page(session.id, before=before, limit=MESSAGE_PAGE_SIZE)
            return _display_messages(session, messages)

    async def _dispatch(self, task: AgentTask, lease: str, trace: TraceContext) -> None:
        # The transaction has committed. A broker failure is recovered by the
        # existing unblocked-session scheduler, not by creating a second task.
        try:
            await self._dispatcher.dispatch(task.run_id, lease, trace)
        except Exception:
            logger.warning("Background run %s awaits scheduler dispatch", task.run_id)

    async def _source(self, uow, command, lease_key):
        if command.session_kind is not SessionKind.AGENT:
            raise SessionNotFound(command.session_id)
        parent, context = await uow.sessions.delegation_source(
            command.session_id, command.run_id, command.execution_epoch
        )
        require_agent_access(parent.owner)
        if self._credentials.key_for(parent.owner).value != lease_key:
            raise McpAuthFailed("Task does not belong to this credential lease")
        return parent, context

    async def delegate(
        self, command, lease_key, trace, kind: str, instruction: str, *, contest_id: str | None = None,
    ) -> AgentTask:
        async with self._uow_factory() as uow:
            parent, context = await self._source(uow, command, lease_key)
            # Replaying the same tool call in a resumed parent must be harmless,
            # while distinct instructions can run side by side.
            identity = ["delegate", str(command.run_id), kind, instruction.strip()]
            selected = _selected_contest(context)
            target = None
            if contest_id is not None:
                if selected and selected != contest_id:
                    raise InvalidTaskTarget("Requested exam differs from the selected exam")
                if not selected:
                    try:
                        target = str(UUID(contest_id))
                    except ValueError as exc:
                        raise InvalidTaskTarget("Invalid exam identifier") from exc
                    identity.append(target)
            task, created = await self._start(
                uow, parent, command.run_id, kind, instruction, identity, context, target,
            )
        if created:
            await self._dispatch(task, lease_key, trace)
        return task

    async def recent(self, command, lease_key):
        async with self._uow_factory() as uow:
            parent, _ = await self._source(uow, command, lease_key)
            return await uow.sessions.agent_tasks(
                parent.owner, parent_session_id=parent.id, limit=8, preview=True,
            )

    async def _start(self, uow, parent, run_id, kind, instruction, identity, page_context, target):
        from application.agent_policy import check_budget

        instruction = instruction.strip()
        if kind not in KINDS or not 1 <= len(instruction) <= 100_000:
            raise ValueError("Invalid task kind or instruction")
        owner = parent.owner
        session_id = _key(["qjudge-task-v1", owner.issuer, owner.subject, identity])
        fingerprint = str(_key([kind, instruction, page_context] + ([target] if target else [])))
        existing = await uow.sessions.get_for_owner(owner, session_id)
        if existing is not None:
            if (existing.kind != SessionKind.TASK or
                    existing.context["agent_task"]["fingerprint"] != fingerprint):
                raise SessionBusy("This request id has already been used")
            return (await uow.sessions.agent_tasks(owner, session_id=session_id))[0], False
        await check_budget(uow.session, owner)
        session = await uow.sessions.create(Session(
            id=session_id, owner=owner, kind=SessionKind.TASK,
            context=task_context(kind, parent.id, run_id, page_context, fingerprint, target),
            title=task_title(kind, instruction),
        ))
        return await self._enqueue(uow, session, instruction, "start"), True

    @staticmethod
    async def _enqueue(uow, session, instruction, key, *, brief=True, retry_failed=False):
        from application.agent_policy import model_for

        meta = session.context["agent_task"]
        model_id = await asyncio.to_thread(model_for, meta["kind"])
        run = await uow.runs.create_queued(session.id, model_id, key)
        metadata = {RUN_TASK_MANIFEST: snapshot_task_manifest(session.context)}
        if retry_failed:
            metadata["retry_failed_task"] = True
        if brief:
            metadata["delegated_brief"] = True
        if meta["page_context"]:
            metadata["page_context"] = meta["page_context"]
        await uow.messages.append_pair(session, run.id, instruction, metadata=metadata)
        return (await uow.sessions.agent_tasks(session.owner, session_id=session.id, run_id=run.id))[0]

    async def retry(self, principal, session_id, *, token, request_id):
        from application.agent_policy import check_budget

        lease = await self._credentials.ensure_ready(principal, token)
        async with self._uow_factory() as uow:
            session = await self._task(uow, principal, session_id, lock=True)
            key = "retry:" + request_id
            previous = await uow.runs.get_by_idempotency_key(session.id, key)
            if previous:
                return (await uow.sessions.agent_tasks(principal, session_id=session.id, run_id=previous.id))[0]
            latest = (await uow.sessions.agent_tasks(principal, session_id=session.id))[0]
            if latest.status not in (RunStatus.CANCELLED, RunStatus.FAILED):
                raise InvalidRunState(latest.run_id, RunStatus.FAILED, latest.status)
            pair = await uow.messages.list_page(session.id, before=None, limit=2)
            prompt = next(m for m in pair if m.role == "user" and m.run_id == latest.run_id)
            await check_budget(uow.session, principal)
            brief = prompt.ordinal == 1 or prompt.metadata.get("delegated_brief", False)
            task = await self._enqueue(
                uow, session, prompt.content, key, brief=brief, retry_failed=latest.status is RunStatus.FAILED,
            )
        await self._dispatch(task, lease.value, current_trace())
        return task
