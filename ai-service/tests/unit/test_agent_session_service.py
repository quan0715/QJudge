"""Lifecycle of each teacher's single persistent agent conversation."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest

from application.agent_session_service import MESSAGE_PAGE_SIZE, AgentSessionService
from application.session_service import SessionBusy
from domain.models import (
    Message,
    Principal,
    Run,
    RunKind,
    RunStatus,
    Session,
    SessionKind,
)


class FakeSessionRepository:
    def __init__(self) -> None:
        self.sessions: dict[UUID, Session] = {}
        self.restarted_while_waiting = False

    async def get_agent(self, principal: Principal) -> Session | None:
        for session in self.sessions.values():
            if (
                session.owner == principal
                and session.kind is SessionKind.AGENT
                and session.archived_at is None
            ):
                return session
        return None

    async def get_or_create_agent(self, principal: Principal) -> Session:
        existing = await self.get_agent(principal)
        if existing is not None:
            return existing
        session = Session(
            id=uuid4(),
            owner=principal,
            title="Agent",
            context={},
            kind=SessionKind.AGENT,
        )
        self.sessions[session.id] = session
        return session

    async def get_for_update(
        self, principal: Principal, session_id: UUID
    ) -> Session | None:
        if self.restarted_while_waiting:
            self.restarted_while_waiting = False
            await self.archive_agent(principal, session_id)
            await self.get_or_create_agent(principal)
        session = self.sessions.get(session_id)
        return session if session is not None and session.owner == principal else None

    async def archive_agent(self, principal: Principal, session_id: UUID) -> None:
        session = self.sessions[session_id]
        assert session.owner == principal
        self.sessions[session_id] = replace(session, archived_at=datetime.now(UTC))


class FakeMessageRepository:
    def __init__(self) -> None:
        self.messages: list[Message] = []

    async def list_page(
        self, session_id: UUID, *, before: int | None, limit: int
    ) -> list[Message]:
        matching = [
            message
            for message in self.messages
            if message.session_id == session_id
            and (before is None or message.ordinal < before)
        ]
        return matching[-limit:]


class FakeUnitOfWork:
    def __init__(self, sessions: FakeSessionRepository) -> None:
        self.sessions = sessions
        self.messages = FakeMessageRepository()
        self.runs = SimpleNamespace(
            has_blocking_run=AsyncMock(return_value=False),
            oldest_queued=AsyncMock(return_value=None),
            cancel_for_restart=AsyncMock(),
            active_for_session=AsyncMock(return_value=None),
        )

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        return None


@pytest.fixture
def teacher() -> Principal:
    return Principal(issuer="issuer", subject="teacher")


@pytest.fixture
def sessions() -> FakeSessionRepository:
    return FakeSessionRepository()


@pytest.fixture
def uow(sessions: FakeSessionRepository) -> FakeUnitOfWork:
    return FakeUnitOfWork(sessions)


@pytest.fixture
def service(uow: FakeUnitOfWork) -> AgentSessionService:
    return AgentSessionService(lambda: uow)


def fill(uow: FakeUnitOfWork, session_id: UUID, count: int) -> None:
    uow.messages.messages = [
        Message(session_id, ordinal, None, "user", str(ordinal))
        for ordinal in range(1, count + 1)
    ]


async def test_open_twice_returns_the_same_session(service, teacher) -> None:
    assert (await service.open(teacher)).session.id == (
        await service.open(teacher)
    ).session.id


async def test_open_returns_the_latest_page_and_the_active_run(
    service, uow, teacher
) -> None:
    session = (await service.open(teacher)).session
    fill(uow, session.id, MESSAGE_PAGE_SIZE + 10)
    run = Run(uuid4(), session.id, RunStatus.RUNNING, RunKind.CHAT, "deepseek-flash")
    uow.runs.active_for_session.return_value = run

    detail = await service.open(teacher)

    assert [message.ordinal for message in detail.messages] == list(
        range(11, MESSAGE_PAGE_SIZE + 11)
    )
    assert detail.active_run == run
    uow.runs.active_for_session.assert_awaited_with(session.id)


async def test_a_run_that_ends_while_the_session_is_read_leaves_no_partial_reply(
    service, uow, teacher
) -> None:
    session = (await service.open(teacher)).session
    run = Run(uuid4(), session.id, RunStatus.RUNNING, RunKind.CHAT, "deepseek-flash")
    # Whichever is read first still sees the run; it is over for the other.
    moments = iter([(run, "half"), (None, "whole")])

    async def active_for_session(_session_id):
        return next(moments)[0]

    async def list_page(session_id, *, before, limit):
        return [Message(session_id, 1, None, "assistant", next(moments)[1])]

    uow.runs.active_for_session = active_for_session
    uow.messages.list_page = list_page

    detail = await service.open(teacher)

    assert (detail.active_run, detail.messages[-1].content) == (run, "whole")


async def test_messages_before_returns_the_preceding_page(
    service, uow, teacher
) -> None:
    session = (await service.open(teacher)).session
    fill(uow, session.id, MESSAGE_PAGE_SIZE + 10)

    page = await service.messages_before(teacher, 11)

    assert [message.ordinal for message in page] == list(range(1, 11))


async def test_messages_before_does_not_create_a_session(
    service, sessions, teacher
) -> None:
    assert await service.messages_before(teacher, 11) == []
    assert sessions.sessions == {}


async def test_restart_archives_and_opens_an_empty_session(
    service, sessions, uow, teacher
) -> None:
    first = await service.open(teacher)
    fill(uow, first.session.id, 2)

    second = await service.restart(teacher)

    assert second.session.id != first.session.id
    assert second.messages == []
    assert sessions.sessions[first.session.id].archived_at is not None


@pytest.mark.parametrize("blocking,queued", [(True, None), (False, object())])
async def test_restart_is_refused_while_a_run_is_active(
    service, uow, teacher, blocking, queued
) -> None:
    first = await service.open(teacher)
    uow.runs.has_blocking_run.return_value = blocking
    uow.runs.oldest_queued.return_value = queued

    with pytest.raises(SessionBusy):
        await service.restart(teacher)

    assert (await service.open(teacher)).session.id == first.session.id


async def test_restart_that_lost_the_race_returns_the_winners_session(
    service, sessions, teacher
) -> None:
    first = await service.open(teacher)
    sessions.restarted_while_waiting = True

    detail = await service.restart(teacher)

    assert detail.session.id != first.session.id
    assert len(sessions.sessions) == 2


async def test_confirmed_recovery_skips_broken_history_and_fences_stale_tabs(service, uow, teacher):
    assert await service.identity(teacher) is None
    original = (await service.open(teacher)).session
    uow.runs.has_blocking_run.return_value = True
    read = uow.messages.list_page

    async def broken(session_id, **kwargs):
        if session_id == original.id:
            raise ValueError("Unreadable history")
        return await read(session_id, **kwargs)

    uow.messages.list_page = broken
    assert await service.identity(teacher) == original.id
    recovered = await service.restart(teacher, expected_session_id=original.id)
    assert not recovered.messages and recovered.session.id != original.id
    with pytest.raises(SessionBusy):
        await service.restart(teacher, expected_session_id=original.id)
    assert await service.identity(teacher) == recovered.session.id
    uow.runs.cancel_for_restart.assert_awaited_once_with(original.id)
