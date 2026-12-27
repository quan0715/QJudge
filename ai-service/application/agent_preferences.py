"""Teacher-managed preferences shared across their own conversations."""
from typing import Any

from domain.models import Principal
from infrastructure.database.agent_preferences import preferences


async def load_instructions(db: Any, principal: Principal) -> str:
    row = await preferences(db, principal)
    return row.instructions if row else ""
