"""SQLAlchemy repository adapters for the AI domain.

Non-key mutations use FOR NO KEY UPDATE (key_share=True) to serialize writers
without blocking artifact FK checks. DELETE acquires its stronger lock itself.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from application.event_reducer import EventProjection, reduce_run_event
from domain.errors import RepositoryConflict
from domain.models import (
    Message,
    Principal,
    Run,
    RunKind,
    RunStatus,
    Session,
    SessionDetail,
    SessionKind,
    StreamEvent,
    Usage,
    UsageSummary,
)
from domain.run_state import ACTIVE_EXECUTION_STATUSES

from .models import (
    ACTIVE_AGENT_SESSION,
    MessageRow,
    RunEventRow,
    RunRow,
    SessionRow,
)

_STREAM_TAIL_MAX_CHARS = 4096
_TASK_RESULT_CHARS = 16_000
_TERMINAL_EVENT_TYPES = frozenset(
    {"run_completed", "run_failed", "run_cancelled"}
)


def _session_from_row(row: SessionRow, *, message_count: int = 0) -> Session:
    return Session(
        id=row.session_id,
        owner=Principal(issuer=row.owner_issuer, subject=row.owner_subject),
        title=row.title,
        context=dict(row.context),
        created_at=row.created_at,
        updated_at=row.updated_at,
        message_count=message_count,
        kind=SessionKind(row.kind),
        archived_at=row.archived_at,
    )


def run_from_row(row: RunRow) -> Run:
    return Run(
        id=row.run_id,
        session_id=row.session_id,
        status=RunStatus(row.status),
        kind=RunKind(row.kind),
        model_id=row.model_id,
        last_sequence=row.last_sequence,
        cancel_requested=row.cancel_requested,
        error_code=row.error_code,
        error_message=row.error_message,
        pause_payload=dict(row.pause_payload),
        usage=Usage(
            input_tokens=row.input_tokens,
            output_tokens=row.output_tokens,
        ),
    )


def _message_from_row(row: MessageRow, *, tail_only: bool = False) -> Message:
    tail = row.stream_tail or {}
    metadata = {} if tail_only else dict(row.metadata_)
    if tail:
        tail_metadata = dict(tail["metadata"])
        if "thinking" in tail_metadata:
            tail_metadata["thinking"] = (
                metadata.get("thinking", "") + tail_metadata["thinking"]
            )
        metadata.update(tail_metadata)
    return Message(
        session_id=row.session_id,
        ordinal=row.ordinal,
        run_id=row.run_id,
        role=row.role,
        content=("" if tail_only else row.content) + tail.get("content", ""),
        metadata=metadata,
        created_at=row.created_at,
    )


async def _latest_assistant_message(
    db_session: AsyncSession, run_id: UUID
) -> MessageRow | None:
    return await db_session.scalar(
        select(MessageRow)
        .where(MessageRow.run_id == run_id, MessageRow.role == "assistant")
        .order_by(MessageRow.ordinal.desc())
        .limit(1)
    )


def _event_from_row(row: RunEventRow) -> StreamEvent:
    return StreamEvent(
        run_id=row.run_id,
        sequence=row.sequence,
        event_type=row.event_type,
        payload=dict(row.payload),
        created_at=row.created_at,
    )


def _apply_run_projection(
    row: RunRow,
    assistant_row: MessageRow | None,
    projection: EventProjection,
    sequence: int,
    *,
    buffer_text: bool = False,
) -> None:
    projected_run = projection.run
    row.status = projected_run.status.value
    row.cancel_requested = projected_run.cancel_requested
    row.error_code = projected_run.error_code
    row.error_message = projected_run.error_message
    row.pause_payload = dict(projected_run.pause_payload)
    row.input_tokens = projected_run.usage.input_tokens
    row.output_tokens = projected_run.usage.output_tokens

    if assistant_row is not None and projection.assistant is not None:
        metadata = {
            **projection.assistant.metadata,
            "run_id": str(row.run_id),
            "run_status": projected_run.status.value,
            "last_event_seq": sequence,
        }
        content = projection.assistant.content
        if buffer_text:
            # PostgreSQL can reuse the existing TOAST pointers for the large
            # snapshot while only this small, independent column changes.
            assistant_row.stream_tail = {"content": content, "metadata": metadata}
            if len(content) + len(metadata.get("thinking", "")) < _STREAM_TAIL_MAX_CHARS:
                return
            merged = _message_from_row(assistant_row)
            content, metadata = merged.content, merged.metadata
        assistant_row.content = content
        assistant_row.metadata_ = metadata
        assistant_row.stream_tail = None


class SqlAlchemySessionRepository:
    def __init__(self, db_session: AsyncSession) -> None:
        self._db_session = db_session

    async def create(self, session: Session) -> Session:
        row = SessionRow(
            session_id=session.id,
            owner_issuer=session.owner.issuer,
            owner_subject=session.owner.subject,
            title=session.title,
            context=dict(session.context),
            kind=session.kind.value,
        )
        self._db_session.add(row)
        await self._db_session.flush()
        return _session_from_row(row, message_count=0)

    async def list_for_owner(self, principal: Principal) -> list[Session]:
        rows = (
            await self._db_session.execute(
                select(SessionRow, func.count(MessageRow.ordinal))
                .outerjoin(MessageRow, MessageRow.session_id == SessionRow.session_id)
                .where(
                    SessionRow.owner_issuer == principal.issuer,
                    SessionRow.owner_subject == principal.subject,
                    SessionRow.kind == SessionKind.CHAT.value,
                )
                .group_by(SessionRow.session_id)
                .order_by(SessionRow.updated_at.desc(), SessionRow.session_id)
            )
        ).all()
        return [
            _session_from_row(row, message_count=int(message_count))
            for row, message_count in rows
        ]

    async def get_for_owner(
        self, principal: Principal, session_id: UUID
    ) -> Session | None:
        result = (
            await self._db_session.execute(
                select(SessionRow, func.count(MessageRow.ordinal))
                .outerjoin(MessageRow, MessageRow.session_id == SessionRow.session_id)
                .where(
                    SessionRow.session_id == session_id,
                    SessionRow.owner_issuer == principal.issuer,
                    SessionRow.owner_subject == principal.subject,
                )
                .group_by(SessionRow.session_id)
            )
        ).one_or_none()
        if result is None:
            return None
        row, message_count = result
        return _session_from_row(row, message_count=int(message_count))

    async def get_detail_for_owner(
        self, principal: Principal, session_id: UUID
    ) -> SessionDetail | None:
        row = await self._db_session.scalar(
            select(SessionRow).where(
                SessionRow.session_id == session_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
        )
        if row is None:
            return None
        message_rows = (
            await self._db_session.scalars(
                select(MessageRow)
                .join(SessionRow, SessionRow.session_id == MessageRow.session_id)
                .where(
                    MessageRow.session_id == session_id,
                    SessionRow.owner_issuer == principal.issuer,
                    SessionRow.owner_subject == principal.subject,
                )
                .order_by(MessageRow.ordinal)
            )
        ).all()
        return SessionDetail(
            session=_session_from_row(row, message_count=len(message_rows)),
            messages=tuple(_message_from_row(item) for item in message_rows),
            created_at=row.created_at,
            updated_at=row.updated_at,
        )

    async def get_for_update(
        self, principal: Principal, session_id: UUID
    ) -> Session | None:
        row = await self._db_session.scalar(
            select(SessionRow)
            .where(
                SessionRow.session_id == session_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
            .with_for_update(key_share=True)
            # The row may have changed while this statement waited for its lock.
            .execution_options(populate_existing=True)
        )
        return _session_from_row(row) if row is not None else None

    async def update(
        self, principal: Principal, session: Session
    ) -> Session | None:
        row = await self._db_session.scalar(
            update(SessionRow)
            .where(
                SessionRow.session_id == session.id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
            .values(title=session.title, context=dict(session.context))
            .returning(SessionRow)
        )
        if row is None:
            return None
        return _session_from_row(row, message_count=session.message_count)

    async def delete(self, principal: Principal, session_id: UUID) -> None:
        await self._db_session.execute(
            delete(SessionRow).where(
                SessionRow.session_id == session_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
        )

    async def get_agent(self, principal: Principal) -> Session | None:
        row = await self._db_session.scalar(
            select(SessionRow).where(
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
                SessionRow.kind == SessionKind.AGENT.value,
                SessionRow.archived_at.is_(None),
            )
        )
        return _session_from_row(row) if row is not None else None

    async def get_or_create_agent(self, principal: Principal) -> Session:
        # A concurrent insert makes this wait, then do nothing; the SELECT below
        # starts after that commit, so READ COMMITTED sees the winner's row.
        await self._db_session.execute(
            insert(SessionRow)
            .values(
                session_id=uuid4(),
                owner_issuer=principal.issuer,
                owner_subject=principal.subject,
                title="Agent",
                kind=SessionKind.AGENT.value,
            )
            .on_conflict_do_nothing(
                index_elements=[SessionRow.owner_issuer, SessionRow.owner_subject],
                index_where=ACTIVE_AGENT_SESSION,
            )
        )
        session = await self.get_agent(principal)
        if session is None:
            raise LookupError("Agent session missing after insert")
        return session

    async def delegation_source(
        self, session_id: UUID, run_id: UUID, epoch: int
    ) -> tuple[Session, dict[str, Any] | None]:
        """Fence a model tool call exactly as the worker fences streamed events."""
        parent = await self._db_session.scalar(
            select(SessionRow).where(
                SessionRow.session_id == session_id,
                SessionRow.kind == SessionKind.AGENT.value,
                SessionRow.archived_at.is_(None),
            ).with_for_update(key_share=True)
        )
        if parent is None:
            raise LookupError("Main conversation no longer active")
        run = await self._db_session.scalar(
            select(RunRow).where(
                RunRow.run_id == run_id,
                RunRow.session_id == session_id,
                RunRow.execution_epoch == epoch,
                RunRow.status == RunStatus.RUNNING.value,
                RunRow.cancel_requested.is_(False),
                RunRow.repair_pending.is_(False),
            ).with_for_update(key_share=True)
        )
        if run is None:
            raise LookupError("Main run no longer active")
        source = (await self._db_session.execute(
            select(MessageRow.metadata_).where(
                MessageRow.session_id == session_id,
                MessageRow.run_id == run_id,
                MessageRow.role == "user",
            ).order_by(MessageRow.ordinal.desc()).limit(1)
        )).scalar_one()
        return _session_from_row(parent), source.get("page_context")

    async def agent_tasks(
        self, principal: Principal, *, session_id: UUID | None = None,
        run_id: UUID | None = None, limit: int = 100, preview: bool = False,
        parent_session_id: UUID | None = None, include_results: bool = False,
        results_since: datetime | None = None,
    ):
        """Read one latest run per task, never matching an ordinary chat's context."""
        from application.agent_tasks import AgentTask, task_title

        latest = (
            select(RunRow.run_id)
            .where(RunRow.session_id == SessionRow.session_id)
            .order_by(RunRow.created_at.desc(), RunRow.run_id.desc())
            .correlate(SessionRow).limit(1).scalar_subquery()
        )
        query = (
            select(SessionRow, RunRow)
            .join(RunRow, RunRow.session_id == SessionRow.session_id)
            .where(
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
                SessionRow.kind == SessionKind.TASK.value,
                SessionRow.archived_at.is_(None),
                RunRow.run_id == (run_id if run_id is not None else latest),
            )
        )
        if session_id is not None:
            query = query.where(SessionRow.session_id == session_id)
        if parent_session_id is not None:
            query = query.where(
                SessionRow.context["agent_task"]["parent_session_id"].as_string() == str(parent_session_id)
            )
        if preview or include_results:
            # Read only a finished assistant message, never tool traces or drafts.
            # The extra character tells the UI when it needs a link to the full answer.
            size = _TASK_RESULT_CHARS + 1 if include_results else 320
            text = (select(func.left(MessageRow.content, size))
                    .where(MessageRow.run_id == RunRow.run_id, MessageRow.role == "assistant")
                    .order_by(MessageRow.ordinal.desc()).limit(1).scalar_subquery())
            wanted = RunRow.status == RunStatus.COMPLETED.value
            if results_since is not None:
                wanted &= RunRow.updated_at > results_since
            query = query.add_columns(case((wanted, text)))
        query = query.order_by(RunRow.updated_at.desc(), SessionRow.session_id).limit(limit)
        items = []
        for session, run, *extra in (await self._db_session.execute(query)).all():
            meta = session.context["agent_task"]
            result = extra[0] if include_results else None
            question = None
            if include_results and run.status == RunStatus.AWAITING_USER_ANSWER.value:
                pause = run.pause_payload or {}
                question = {
                    "question": pause.get("question", ""),
                    "options": pause.get("options", []),
                    "input_type": pause.get("input_type", "text"),
                    "pause_sequence": run.last_sequence,
                }
            items.append(AgentTask(
                session_id=session.session_id, run_id=run.run_id,
                kind=meta["kind"], title=task_title(meta["kind"], session.title),
                status=RunStatus(run.status), model_id=run.model_id,
                created_at=session.created_at, updated_at=run.updated_at,
                error_code=run.error_code,
                page_context=meta.get("page_context"),
                summary=(extra[0] or "") if preview else "",
                parent_session_id=UUID(meta["parent_session_id"]) if meta.get("parent_session_id") else None,
                parent_run_id=UUID(meta["parent_run_id"]) if meta.get("parent_run_id") else None,
                result_text=result[:_TASK_RESULT_CHARS] if result is not None else None,
                result_truncated=bool(result and len(result) > _TASK_RESULT_CHARS),
                pending_question=question,
            ))
        return items

    async def archive_agent(self, principal: Principal, session_id: UUID) -> None:
        await self._db_session.execute(
            update(SessionRow)
            .where(
                SessionRow.session_id == session_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
                SessionRow.kind == SessionKind.AGENT.value,
                SessionRow.archived_at.is_(None),
            )
            .values(archived_at=func.now())
        )


class SqlAlchemyUsageReader:
    def __init__(self, db_session: AsyncSession) -> None:
        self._db_session = db_session

    async def get_for_owner(self, principal: Principal) -> Usage:
        summary = await self.get_summary_for_owner(principal)
        return Usage(
            input_tokens=summary.total_input_tokens,
            output_tokens=summary.total_output_tokens,
        )

    async def get_summary_for_owner(
        self, principal: Principal
    ) -> UsageSummary:
        result = (
            await self._db_session.execute(
                select(
                    func.coalesce(func.sum(RunRow.input_tokens), 0),
                    func.coalesce(func.sum(RunRow.output_tokens), 0),
                    func.count(RunRow.run_id),
                    func.max(RunRow.updated_at),
                )
                .select_from(RunRow)
                .join(SessionRow, SessionRow.session_id == RunRow.session_id)
                .where(
                    SessionRow.owner_issuer == principal.issuer,
                    SessionRow.owner_subject == principal.subject,
                )
            )
        ).one()
        return UsageSummary(
            total_input_tokens=int(result[0]),
            total_output_tokens=int(result[1]),
            total_runs=int(result[2]),
            updated_at=result[3],
        )


class SqlAlchemyRunRepository:
    """Persist runs and their ordered event/message projections."""

    def __init__(self, db_session: AsyncSession) -> None:
        self._session = db_session

    async def create(self, run: Run) -> Run:
        row = RunRow(
            run_id=run.id,
            session_id=run.session_id,
            status=run.status.value,
            kind=run.kind.value,
            model_id=run.model_id,
            idempotency_key=f"run:{run.id}",
            error_code=run.error_code,
            error_message=run.error_message,
            pause_payload=dict(run.pause_payload),
            cancel_requested=run.cancel_requested,
            last_sequence=run.last_sequence,
            input_tokens=run.usage.input_tokens,
            output_tokens=run.usage.output_tokens,
        )
        self._session.add(row)
        await self._session.flush()
        return run_from_row(row)

    async def get(self, run_id: UUID) -> Run | None:
        row = await self._session.get(RunRow, run_id)
        return run_from_row(row) if row is not None else None

    async def get_for_owner(
        self, principal: Principal, run_id: UUID
    ) -> Run | None:
        row = await self._session.scalar(
            select(RunRow)
            .join(SessionRow, SessionRow.session_id == RunRow.session_id)
            .where(
                RunRow.run_id == run_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
        )
        return run_from_row(row) if row is not None else None

    async def get_for_update(
        self, principal: Principal, run_id: UUID
    ) -> Run | None:
        row = await self._session.scalar(
            select(RunRow)
            .join(SessionRow, SessionRow.session_id == RunRow.session_id)
            .where(
                RunRow.run_id == run_id,
                SessionRow.owner_issuer == principal.issuer,
                SessionRow.owner_subject == principal.subject,
            )
            .with_for_update(of=RunRow, key_share=True)
        )
        return run_from_row(row) if row is not None else None

    async def get_by_idempotency_key(
        self, session_id: UUID, idempotency_key: str
    ) -> Run | None:
        row = await self._session.scalar(
            select(RunRow).where(
                RunRow.session_id == session_id,
                RunRow.idempotency_key == idempotency_key,
            )
        )
        return run_from_row(row) if row is not None else None

    async def create_queued(
        self, session_id: UUID, model_id: str, idempotency_key: str
    ) -> Run:
        row = RunRow(
            run_id=uuid4(),
            session_id=session_id,
            status=RunStatus.QUEUED.value,
            kind=RunKind.CHAT.value,
            model_id=model_id,
            idempotency_key=idempotency_key,
        )
        self._session.add(row)
        try:
            await self._session.flush()
        except IntegrityError as exc:
            raise RepositoryConflict("run idempotency key already exists") from exc
        return run_from_row(row)

    async def has_blocking_run(
        self, session_id: UUID, excluding: UUID | None = None
    ) -> bool:
        blocking = await self._session.scalar(
            select(RunRow.run_id)
            .where(
                RunRow.session_id == session_id,
                RunRow.run_id != excluding if excluding is not None else True,
                RunRow.status.in_(
                    [status.value for status in ACTIVE_EXECUTION_STATUSES]
                ),
            )
            .limit(1)
        )
        return blocking is not None

    async def oldest_queued(
        self, session_id: UUID, excluding: UUID | None = None
    ) -> Run | None:
        statement = select(RunRow).where(
            RunRow.session_id == session_id,
            RunRow.status == RunStatus.QUEUED.value,
        )
        if excluding is not None:
            statement = statement.where(RunRow.run_id != excluding)
        row = await self._session.scalar(
            statement.order_by(RunRow.created_at, RunRow.run_id).limit(1)
        )
        return run_from_row(row) if row is not None else None

    async def oldest_queued_after_terminal(self, run_id: UUID) -> Run | None:
        terminal = await self._session.get(RunRow, run_id)
        if terminal is None or RunStatus(terminal.status) not in {
            RunStatus.COMPLETED,
            RunStatus.FAILED,
            RunStatus.CANCELLED,
        }:
            return None

        # Serialize terminal handoff against new starts and Worker claims for
        # this session. The actual queue call remains outside this transaction.
        await self._session.scalar(
            select(SessionRow.session_id)
            .where(SessionRow.session_id == terminal.session_id)
            .with_for_update(key_share=True)
        )
        if await self.has_blocking_run(terminal.session_id, excluding=run_id):
            return None
        return await self.oldest_queued(terminal.session_id, excluding=run_id)

    async def cancel_for_restart(self, session_id: UUID) -> None:
        """Caller holds the owned main session lock. Leave delegated work intact."""
        ids = list(await self._session.scalars(
            select(RunRow.run_id).where(
                RunRow.session_id == session_id,
                RunRow.status.in_([RunStatus.QUEUED.value, *(s.value for s in ACTIVE_EXECUTION_STATUSES)]),
            ).order_by(RunRow.run_id).with_for_update(key_share=True)
        ))
        for run_id in ids:
            # A terminal event also closes open streams on other devices.
            await self.append_event(run_id, {"type": "run_cancelled"})

    async def active_for_session(self, session_id: UUID) -> Run | None:
        row = await self._session.scalar(
            select(RunRow)
            .where(
                RunRow.session_id == session_id,
                RunRow.status.in_(
                    [
                        RunStatus.QUEUED.value,
                        *(status.value for status in ACTIVE_EXECUTION_STATUSES),
                    ]
                ),
            )
            .order_by(
                RunRow.status == RunStatus.QUEUED.value,
                RunRow.created_at,
                RunRow.run_id,
            )
            .limit(1)
        )
        return run_from_row(row) if row is not None else None

    async def update(self, run: Run) -> Run:
        row = await self._session.get(RunRow, run.id)
        if row is None:
            raise LookupError(f"Run not found: {run.id}")
        _apply_run_projection(row, None, EventProjection(run, None), run.last_sequence)
        row.kind = run.kind.value
        row.model_id = run.model_id
        row.last_sequence = run.last_sequence
        await self._session.flush()
        return run_from_row(row)

    async def _latest_event(self, run_id: UUID) -> RunEventRow | None:
        return await self._session.scalar(
            select(RunEventRow)
            .where(RunEventRow.run_id == run_id)
            .order_by(RunEventRow.sequence.desc())
            .limit(1)
        )

    async def append_event(
        self, run_id: UUID, event: dict[str, Any]
    ) -> StreamEvent:
        run_row = await self._session.scalar(
            select(RunRow).where(RunRow.run_id == run_id).with_for_update(key_share=True)
        )
        if run_row is None:
            raise LookupError(f"Run not found: {run_id}")

        if (
            RunStatus(run_row.status)
            in {RunStatus.COMPLETED, RunStatus.FAILED, RunStatus.CANCELLED}
            and event.get("type") not in _TERMINAL_EVENT_TYPES
        ):
            latest = await self._latest_event(run_id)
            if latest is not None:
                return _event_from_row(latest)
            return StreamEvent(
                run_id=run_id,
                sequence=run_row.last_sequence,
                event_type=str(event.get("type", "")),
                payload=dict(event),
            )

        sequence = run_row.last_sequence + 1
        assistant_row = await _latest_assistant_message(self._session, run_id)
        buffer_text = event.get("type") in {"thinking_delta", "agent_message_delta"}
        assistant = (
            _message_from_row(assistant_row, tail_only=buffer_text)
            if assistant_row is not None else None
        )
        projection = reduce_run_event(run_from_row(run_row), assistant, {**event, "seq": sequence})
        _apply_run_projection(
            run_row, assistant_row, projection, sequence, buffer_text=buffer_text
        )

        payload = {
            **event,
            "seq": sequence,
            "run_status": projection.run.status.value,
        }
        event_row = RunEventRow(
            run_id=run_id,
            sequence=sequence,
            event_type=str(event["type"]),
            payload=payload,
        )
        self._session.add(event_row)
        run_row.last_sequence = sequence
        await self._session.flush()
        return _event_from_row(event_row)

    async def list_events(
        self, run_id: UUID, after: int = 0
    ) -> list[StreamEvent]:
        rows = (
            await self._session.scalars(
                select(RunEventRow)
                .where(
                    RunEventRow.run_id == run_id,
                    RunEventRow.sequence > after,
                )
                .order_by(RunEventRow.sequence)
            )
        ).all()
        return [_event_from_row(row) for row in rows]

    async def list_events_for_owner(
        self, principal: Principal, run_id: UUID, after: int = 0
    ) -> list[StreamEvent]:
        rows = (
            await self._session.scalars(
                select(RunEventRow)
                .join(RunRow, RunRow.run_id == RunEventRow.run_id)
                .join(SessionRow, SessionRow.session_id == RunRow.session_id)
                .where(
                    RunEventRow.run_id == run_id,
                    RunEventRow.sequence > after,
                    SessionRow.owner_issuer == principal.issuer,
                    SessionRow.owner_subject == principal.subject,
                )
                .order_by(RunEventRow.sequence)
            )
        ).all()
        return [_event_from_row(row) for row in rows]


class SqlAlchemyMessageRepository:
    """Allocate message ordinals while the owning Session row is locked."""

    def __init__(self, db_session: AsyncSession) -> None:
        self._session = db_session

    async def append(self, message: Message) -> Message:
        row = MessageRow(
            session_id=message.session_id,
            ordinal=message.ordinal,
            run_id=message.run_id,
            role=message.role,
            content=message.content,
            metadata_=dict(message.metadata),
        )
        self._session.add(row)
        await self._session.flush()
        return _message_from_row(row)

    async def list_for_session(self, session_id: UUID) -> list[Message]:
        rows = (
            await self._session.scalars(
                select(MessageRow)
                .where(MessageRow.session_id == session_id)
                .order_by(MessageRow.ordinal)
            )
        ).all()
        return [_message_from_row(row) for row in rows]

    async def list_page(
        self, session_id: UUID, *, before: int | None, limit: int
    ) -> list[Message]:
        statement = select(MessageRow).where(MessageRow.session_id == session_id)
        if before is not None:
            statement = statement.where(MessageRow.ordinal < before)
        rows = (
            await self._session.scalars(
                statement.order_by(MessageRow.ordinal.desc()).limit(limit)
            )
        ).all()
        return [_message_from_row(row) for row in reversed(rows)]

    async def append_pair(
        self,
        session: Session,
        run_id: UUID,
        prompt: str,
        metadata: dict[str, Any] | None = None,
    ) -> tuple[Message, Message]:
        session_row = await self._session.scalar(
            select(SessionRow)
            .where(SessionRow.session_id == session.id)
            .with_for_update(key_share=True)
        )
        if session_row is None:
            raise LookupError(f"Session not found: {session.id}")

        user_ordinal = session_row.next_message_ordinal
        assistant_ordinal = user_ordinal + 1
        user_row = MessageRow(
            session_id=session.id,
            ordinal=user_ordinal,
            run_id=run_id,
            role="user",
            content=prompt,
            metadata_=dict(metadata or {}),
        )
        assistant_row = MessageRow(
            session_id=session.id,
            ordinal=assistant_ordinal,
            run_id=run_id,
            role="assistant",
            content="",
        )
        session_row.next_message_ordinal = assistant_ordinal + 1
        self._session.add_all([user_row, assistant_row])
        await self._session.flush()
        return _message_from_row(user_row), _message_from_row(assistant_row)

    async def record_decisions(
        self, run_id: UUID, decisions: list[dict[str, Any]]
    ) -> None:
        """Append one approval round. The caller must hold the run's row lock."""
        row = await _latest_assistant_message(self._session, run_id)
        if row is None:
            raise LookupError(f"Assistant message not found for run: {run_id}")
        # Stored outside stream_tail, which is dropped or replaced on every flush.
        row.metadata_ = {
            **row.metadata_,
            "approval_history": [
                *row.metadata_.get("approval_history", []),
                {
                    "content_offset": len(_message_from_row(row).content),
                    "decisions": decisions,
                },
            ],
        }
        await self._session.flush()
