"""Preferences are shared only by sessions with the same verified owner."""
from typing import Any

from sqlalchemy import String, Text, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from domain.models import Principal
from infrastructure.database.base import Base


class AgentPreferencesRow(Base):
    __tablename__ = "agent_preferences"
    __table_args__ = {"schema": "ai"}
    owner_issuer: Mapped[str] = mapped_column(String(255), primary_key=True)
    owner_subject: Mapped[str] = mapped_column(String(255), primary_key=True)
    instructions: Mapped[str] = mapped_column(Text, server_default="")


async def preferences(db: AsyncSession, principal: Principal, changes: dict[str, Any] | None = None):
    owner = {"owner_issuer": principal.issuer, "owner_subject": principal.subject}
    if changes:
        await db.execute(
            insert(AgentPreferencesRow).values(**owner, **changes)
            .on_conflict_do_update(index_elements=list(owner), set_=changes)
        )
    return await db.scalar(select(AgentPreferencesRow).filter_by(**owner))
