"""PostgreSQL coverage for the single persistent agent conversation."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from application.agent_policy import usage
from application.agent_tasks import AgentTaskService, task_context
from application.agent_session_service import AgentSessionService
from application.run_service import RunService, StaleApproval
from application.session_service import SessionBusy
from domain.models import Principal, Session, SessionKind
from domain.ports import CredentialLeaseKey
from infrastructure.database.agent_preferences import preferences
from infrastructure.database.models import MessageRow, RunRow, SessionRow
from infrastructure.database.repositories import SqlAlchemyRunRepository
from infrastructure.database.uow import SqlAlchemyUnitOfWork
from main import _ActiveRunReader
from worker.runtime import SqlAlchemyWorkerRunStore


@pytest.fixture
def teacher() -> Principal:
    return Principal(issuer="https://issuer.example", subject="teacher-a")


@pytest.fixture
def other_teacher() -> Principal:
    return Principal(issuer="https://issuer.example", subject="teacher-b")


@pytest_asyncio.fixture
async def session_factory(db_engine):
    return async_sessionmaker(db_engine, class_=AsyncSession, expire_on_commit=False)


@pytest.fixture
def uow_factory(session_factory):
    return lambda: SqlAlchemyUnitOfWork(session_factory)


@pytest.fixture
def service(uow_factory) -> AgentSessionService:
    return AgentSessionService(uow_factory)


async def _agent_rows(session_factory) -> list[SessionRow]:
    async with session_factory() as db_session:
        return list(
            await db_session.scalars(
                select(SessionRow).where(SessionRow.kind == "agent")
            )
        )


def _run(session_id: UUID, status: str, created_at: datetime) -> RunRow:
    run_id = uuid4()
    return RunRow(
        run_id=run_id,
        session_id=session_id,
        status=status,
        kind="chat",
        model_id="test-model",
        idempotency_key=str(run_id),
        created_at=created_at,
    )


async def _add_messages(session_factory, session_id: UUID, count: int) -> None:
    async with session_factory.begin() as db_session:
        db_session.add_all(
            MessageRow(
                session_id=session_id,
                ordinal=ordinal,
                role="user",
                content=f"message {ordinal}",
            )
            for ordinal in range(1, count + 1)
        )


async def test_concurrent_open_creates_one_session(
    uow_factory, session_factory, teacher: Principal
) -> None:
    both_in_transaction = asyncio.Barrier(2)

    async def open_in_own_transaction() -> UUID:
        async with uow_factory() as uow:
            await both_in_transaction.wait()
            return (await uow.sessions.get_or_create_agent(teacher)).id

    first, second = await asyncio.gather(
        open_in_own_transaction(), open_in_own_transaction()
    )

    assert first == second
    assert [row.session_id for row in await _agent_rows(session_factory)] == [first]


async def test_agent_session_is_absent_from_owner_list_and_active_runs(
    service: AgentSessionService, uow_factory, session_factory, teacher: Principal
) -> None:
    agent = (await service.open(teacher)).session
    chat = Session(id=uuid4(), owner=teacher, title="Chat", context={})
    async with uow_factory() as uow:
        await uow.sessions.create(chat)
    now = datetime.now(UTC)
    chat_run = _run(chat.id, "running", now)
    async with session_factory.begin() as db_session:
        db_session.add_all([_run(agent.id, "running", now), chat_run])

    async with uow_factory() as uow:
        listed = await uow.sessions.list_for_owner(teacher)
    active = await _ActiveRunReader(session_factory).list_for_owner(teacher)

    assert [session.id for session in listed] == [chat.id]
    assert [run.id for run in active] == [chat_run.run_id]


async def test_list_page_walks_back_without_gap_or_overlap(
    service: AgentSessionService, session_factory, teacher: Principal
) -> None:
    session = (await service.open(teacher)).session
    await _add_messages(session_factory, session.id, 120)

    latest = (await service.open(teacher)).messages
    middle = await service.messages_before(teacher, latest[0].ordinal)
    oldest = await service.messages_before(teacher, middle[0].ordinal)

    assert [len(page) for page in (oldest, middle, latest)] == [20, 50, 50]
    assert [message.ordinal for message in [*oldest, *middle, *latest]] == list(
        range(1, 121)
    )
    assert await service.messages_before(teacher, oldest[0].ordinal) == []


async def test_messages_before_does_not_create_a_session(
    service: AgentSessionService, session_factory, teacher: Principal
) -> None:
    assert await service.messages_before(teacher, 1000) == []
    assert await _agent_rows(session_factory) == []


async def test_other_teacher_cannot_read_messages(
    service: AgentSessionService,
    session_factory,
    teacher: Principal,
    other_teacher: Principal,
) -> None:
    session = (await service.open(teacher)).session
    await _add_messages(session_factory, session.id, 3)

    detail = await service.open(other_teacher)

    assert detail.session.id != session.id
    assert detail.messages == []
    assert await service.messages_before(other_teacher, 1000) == []


async def test_concurrent_restarts_archive_once_and_share_the_new_session(
    service: AgentSessionService, session_factory, teacher: Principal
) -> None:
    original = (await service.open(teacher)).session
    both_read_original = asyncio.Barrier(2)

    class RacingUnitOfWork(SqlAlchemyUnitOfWork):
        """Hold each transaction before its lock until both read the same row."""

        async def __aenter__(self):
            await super().__aenter__()
            lock_session = self.sessions.get_for_update

            async def lock_after_both_read(principal, session_id):
                assert session_id == original.id
                await both_read_original.wait()
                return await lock_session(principal, session_id)

            self.sessions.get_for_update = lock_after_both_read
            return self

    racing = AgentSessionService(lambda: RacingUnitOfWork(session_factory))
    async with asyncio.timeout(10):
        first, second = await asyncio.gather(
            racing.restart(teacher), racing.restart(teacher)
        )

    assert first.session.id == second.session.id
    archived = {
        row.session_id: row.archived_at is not None
        for row in await _agent_rows(session_factory)
    }
    assert archived == {original.id: True, first.session.id: False}


async def test_active_run_prefers_execution_over_the_oldest_queued_run(
    service: AgentSessionService, session_factory, teacher: Principal
) -> None:
    session = (await service.open(teacher)).session
    now = datetime.now(UTC)
    paused = _run(session.id, "awaiting_approval", now)
    oldest_queued = _run(session.id, "queued", now - timedelta(minutes=2))
    async with session_factory.begin() as db_session:
        db_session.add_all(
            [
                _run(session.id, "completed", now - timedelta(minutes=3)),
                oldest_queued,
                _run(session.id, "queued", now - timedelta(minutes=1)),
                paused,
            ]
        )

    active_run = (await service.open(teacher)).active_run
    assert active_run is not None and active_run.id == paused.run_id
    with pytest.raises(SessionBusy):
        await service.restart(teacher)

    async with session_factory.begin() as db_session:
        (await db_session.get(RunRow, paused.run_id)).status = "completed"

    active_run = (await service.open(teacher)).active_run
    assert active_run is not None and active_run.id == oldest_queued.run_id


async def test_claimed_run_knows_which_kind_of_session_it_belongs_to(
    service: AgentSessionService, uow_factory, session_factory, teacher: Principal
) -> None:
    agent = (await service.open(teacher)).session
    chat = Session(id=uuid4(), owner=teacher, title="Chat", context={})
    async with uow_factory() as uow:
        await uow.sessions.create(chat)
    now = datetime.now(UTC)
    runs = [_run(agent.id, "queued", now), _run(chat.id, "queued", now)]
    run_ids = [run.run_id for run in runs]
    async with session_factory.begin() as db_session:
        db_session.add_all(runs)

    store = SqlAlchemyWorkerRunStore(session_factory, dispatcher=None)
    claims = [await store.claim_for_execution(run_id) for run_id in run_ids]

    assert [claim.session_kind for claim in claims] == [
        SessionKind.AGENT,
        SessionKind.CHAT,
    ]


async def test_task_claims_keep_capacity_for_foreground_and_resume_in_order(
    service: AgentSessionService, uow_factory, session_factory,
) -> None:
    # Preferences outlive session truncation in the integration fixture.
    teacher = Principal("https://issuer.example", str(uuid4()))
    main = (await service.open(teacher)).session
    tasks = [
        Session(id=uuid4(), owner=teacher, title="Task", context={}, kind=SessionKind.TASK)
        for _ in range(2)
    ]
    async with uow_factory() as uow:
        for task in tasks:
            await uow.sessions.create(task)
    now = datetime.now(UTC)
    work = [_run(s.id, "queued", now) for s in tasks]
    foreground = _run(main.id, "queued", now)
    async with session_factory.begin() as db:
        db.add_all([*work, foreground])
        await db.flush()
        await preferences(db, teacher, {"instructions": "簡短"})
        db.add(MessageRow(
            session_id=main.id, run_id=foreground.run_id, ordinal=1,
            role="user", content="請說明",
        ))

    store = SqlAlchemyWorkerRunStore(session_factory, dispatcher=None)
    claims = await asyncio.gather(*(store.claim_for_execution(r.run_id) for r in work))
    assert sum(claim is not None for claim in claims) == 1
    running, waiting = (work if claims[0] else work[::-1])
    claimed = await store.claim_for_execution(foreground.run_id)
    assert claimed.prompt.endswith("</teacher_preferences>\n\n請說明")
    assert "簡短" in claimed.prompt
    assert await store.unblocked_queued_runs() == []
    async with session_factory.begin() as db:
        assert await db.scalar(select(MessageRow.content)) == "請說明"
        (await db.get(RunRow, running.run_id)).status = "awaiting_approval"
    assert [r.run_id for r in await store.unblocked_queued_runs()] == [waiting.run_id]
    assert await store.claim_for_execution(waiting.run_id) is not None


async def test_daily_tokens_include_archived_work_and_exclude_chat_other_owners_and_yesterday(
    service, uow_factory, session_factory, teacher, other_teacher, monkeypatch,
) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    archived = (await service.open(teacher)).session
    main = (await service.restart(teacher)).session
    stranger = (await service.open(other_teacher)).session
    task = Session(id=uuid4(), owner=teacher, title="Task", context={}, kind=SessionKind.TASK)
    chat = Session(id=uuid4(), owner=teacher, title="Chat", context={})
    async with uow_factory() as uow:
        await uow.sessions.create(task)
        await uow.sessions.create(chat)
    now = datetime.now(UTC)
    async with session_factory.begin() as db:
        rows = [_run(s.id, "completed", now) for s in (archived, main, stranger, task, chat)]
        rows.append(_run(main.id, "completed", now - timedelta(days=1)))
        for row in rows:
            row.started_at = row.created_at
            row.input_tokens, row.output_tokens = 7, 3
        # A task queued just before midnight is charged to the day it starts.
        rows[3].created_at = now - timedelta(days=1)
        db.add_all(rows)
        await db.flush()
        assert (await usage(db, teacher))["tokens_today"] == 30


async def test_two_decisions_in_one_run_are_both_kept(
    service: AgentSessionService, uow_factory, session_factory, teacher: Principal, monkeypatch
) -> None:
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    monkeypatch.setattr("application.agent_policy.model_for", lambda role: "test-model")

    class ReadyCredentials:
        async def ensure_ready(self, principal, subject_token):
            return CredentialLeaseKey("lease")

    class Dispatcher:
        async def dispatch(self, run_id, credential_lease_key, trace_context):
            pass

    session = (await service.open(teacher)).session
    runs = RunService(uow_factory, ReadyCredentials(), Dispatcher())
    run = await runs.start(teacher, session.id, "Fix it", "test-model", "key", "token")
    request = {
        "name": "qjudge_exam",
        "args": {"action": "update", "contest_id": "c1", "question_id": "q1", "score": 10},
    }

    async def run_agent(*events: dict) -> int:
        async with session_factory.begin() as db_session:
            (await db_session.get(RunRow, run.id)).status = "running"
            repository = SqlAlchemyRunRepository(db_session)
            for event in events:
                stored = await repository.append_event(run.id, event)
            return stored.sequence

    pause = {"type": "awaiting_approval", "action_requests": [request]}
    first_pause = await run_agent(
        {"type": "agent_message_delta", "content": "題目😀"}, pause
    )
    await runs.approve(
        teacher, run.id, None, "token",
        decisions=[{"type": "reject", "message": "選項再難一點"}],
        pause_sequence=first_pause,
    )
    second_pause = await run_agent(
        {"type": "agent_message_delta", "content": "重提"},
        {"type": "thinking_delta", "content": "a" * 4096},
        pause,
    )
    with pytest.raises(StaleApproval):
        await runs.approve(
            teacher, run.id, None, "token",
            decisions=[{"type": "approve"}],
            pause_sequence=first_pause,
        )
    updated = await runs.approve(
        teacher, run.id, None, "token",
        decisions=[{"type": "edit", "args": {**request["args"], "score": 6}}],
        pause_sequence=second_pause,
    )
    await run_agent({"type": "agent_message_delta", "content": "完成"})

    history = [
        {
            "content_offset": 3,
            "decisions": [{"type": "reject", "message": "選項再難一點"}],
        },
        {"content_offset": 5, "decisions": [{"type": "edit"}]},
    ]
    assert updated.pause_payload["command"]["decisions"][0]["edited_action"] == {
        "name": "qjudge_exam",
        "args": {**request["args"], "score": 6},
    }
    streaming = (await service.open(teacher)).messages
    assert [message.role for message in streaming] == ["user", "assistant"]
    assert streaming[-1].content == "題目😀重提完成"
    assert streaming[-1].metadata["approval_history"] == history

    await run_agent({"type": "run_completed"})

    assert (await service.open(teacher)).messages[-1].metadata[
        "approval_history"
    ] == history


async def test_task_result_is_available_to_its_parent_and_followup_only(
    service, uow_factory, session_factory, teacher, other_teacher,
) -> None:
    main = (await service.open(teacher)).session
    parent_run = uuid4()
    task = Session(
        id=uuid4(), owner=teacher, title="驗題", kind=SessionKind.TASK,
        context=task_context("verify", main.id, parent_run, None, "example"),
    )
    async with uow_factory() as uow:
        await uow.sessions.create(task)
    now = datetime.now(UTC)
    completed = _run(task.id, "completed", now)
    followup = _run(main.id, "queued", now)
    answer = "第 2 題漏了空陣列邊界。"
    async with session_factory.begin() as db:
        db.add_all([completed, followup])
        await db.flush()
        db.add_all([
            MessageRow(session_id=task.id, run_id=completed.run_id, ordinal=2,
                       role="assistant", content=answer),
            MessageRow(session_id=main.id, run_id=followup.run_id, ordinal=1,
                       role="user", content="那要怎麼補？"),
        ])
    tasks = AgentTaskService(uow_factory, None, None)
    assert await tasks.list_tasks(other_teacher) == []
    item, = await tasks.list_tasks(teacher)
    assert (item.parent_session_id, item.parent_run_id) == (main.id, parent_run)
    assert item.result_text == answer and not item.result_truncated
    cached, = await tasks.list_tasks(teacher, results_since=item.updated_at)
    assert cached.result_text is None and cached.run_id == item.run_id
    store = SqlAlchemyWorkerRunStore(session_factory, dispatcher=None)
    claim = await store.claim_for_execution(followup.run_id)
    assert answer in claim.prompt and claim.prompt.endswith("那要怎麼補？")
    async with uow_factory() as uow:
        assert not await uow.sessions.agent_tasks(teacher, parent_session_id=uuid4(), preview=True)
        original, = await uow.messages.list_page(main.id, before=None, limit=2)
        assert original.content == "那要怎麼補？"

    # A subsequent pause replaces the old answer; internal state must not leak.
    paused = _run(task.id, "awaiting_user_answer", now + timedelta(seconds=1))
    paused.last_sequence = 8
    paused.pause_payload = {"question": "保留原題？", "options": ["是", "否"],
                            "input_type": "choice", "internal": "private"}
    async with session_factory.begin() as db:
        db.add(paused)
    current, = await tasks.list_tasks(teacher, results_since=item.updated_at)
    assert current.run_id == paused.run_id and current.result_text is None
    assert current.pending_question == {
        "question": "保留原題？", "options": ["是", "否"], "input_type": "choice",
        "pause_sequence": paused.last_sequence,
    }


@pytest.mark.parametrize("status", ["running", "awaiting_approval", "awaiting_user_answer"])
async def test_recovery_fences_active_and_queued_work_only_in_the_confirmed_conversation(
    service, uow_factory, session_factory, teacher, other_teacher, status,
):
    main = (await service.open(teacher)).session
    other = (await service.open(other_teacher)).session
    task = Session(id=uuid4(), owner=teacher, title="Task", context={}, kind=SessionKind.TASK)
    async with uow_factory() as uow:
        await uow.sessions.create(task)
    now = datetime.now(UTC)
    active, waiting = _run(main.id, status, now), _run(main.id, "queued", now)
    background, foreign = _run(task.id, "running", now), _run(other.id, "running", now)
    async with session_factory.begin() as db:
        db.add_all([active, waiting, background, foreign])
    with pytest.raises(SessionBusy):
        await service.restart(teacher, expected_session_id=other.id)
    result = await service.restart(teacher, expected_session_id=main.id)
    assert result.session.id != main.id and result.active_run is None
    async with uow_factory() as uow:
        for row in (active, waiting):
            run = await uow.runs.get_for_owner(teacher, row.run_id)
            assert run.status.value == "cancelled" and run.cancel_requested
            events = await uow.runs.list_events(row.run_id)
            assert events[-1].event_type == "run_cancelled"
        for row, owner in ((background, teacher), (foreign, other_teacher)):
            run = await uow.runs.get_for_owner(owner, row.run_id)
            assert run.status.value == "running" and not run.cancel_requested
    store = SqlAlchemyWorkerRunStore(session_factory, dispatcher=None)
    assert not await store.execution_active(active.run_id, active.execution_epoch)
