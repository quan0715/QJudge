"""Use cases for each teacher's single persistent agent conversation."""

from __future__ import annotations

from collections.abc import Callable

from application.session_service import SessionBusy
from domain.models import AgentSessionDetail, Message, Principal, Session
from domain.ports import UnitOfWork

MESSAGE_PAGE_SIZE = 50


class AgentSessionService:
    def __init__(self, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    async def open(self, principal: Principal) -> AgentSessionDetail:
        async with self._uow_factory() as uow:
            session = await uow.sessions.get_or_create_agent(principal)
            return await self._detail(uow, session)

    async def restart(self, principal: Principal) -> AgentSessionDetail:
        async with self._uow_factory() as uow:
            current = await uow.sessions.get_or_create_agent(principal)
            locked = await uow.sessions.get_for_update(principal, current.id)
            # Another restart may have archived this session while we waited for
            # the lock. Its replacement is what this request asked for too.
            if locked is not None and locked.archived_at is None:
                if (
                    await uow.runs.has_blocking_run(current.id)
                    or await uow.runs.oldest_queued(current.id) is not None
                ):
                    raise SessionBusy("Cancel active runs before restarting")
                await uow.sessions.archive_agent(principal, current.id)
            session = await uow.sessions.get_or_create_agent(principal)
            return await self._detail(uow, session)

    async def messages_before(
        self, principal: Principal, before: int
    ) -> list[Message]:
        async with self._uow_factory() as uow:
            session = await uow.sessions.get_agent(principal)
            if session is None:
                return []
            return await uow.messages.list_page(
                session.id, before=before, limit=MESSAGE_PAGE_SIZE
            )

    async def _detail(self, uow: UnitOfWork, session: Session) -> AgentSessionDetail:
        # The run first: when it ends in between, a finished reply is still called
        # active. The other way around, half a reply would pass for the whole one.
        active_run = await uow.runs.active_for_session(session.id)
        messages = await uow.messages.list_page(
            session.id, before=None, limit=MESSAGE_PAGE_SIZE
        )
        return AgentSessionDetail(
            session=session, messages=messages, active_run=active_run
        )
