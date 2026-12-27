"""Teacher workspace admission and server-controlled model selection."""
from datetime import datetime, timedelta, timezone
from typing import Any

from config import get_settings
from domain.agent_access import require_agent_access
from domain.models import Principal, SessionKind
from infrastructure.agent.model_catalog import process_model_catalog
from infrastructure.database import agent_budget

_EFFORT = {
    "orchestrator": "high",
    "generate": "high",
    "revise": "medium",
    "verify": "high",
    "translate": "low",
    "grade": "high",
    "analyze": "medium",
    "summarize": "low",
}
_TAIPEI = timezone(timedelta(hours=8))


class AgentLimitExceeded(Exception):
    """The owner exhausted their daily token allowance or active run slots."""


def model_for(kind: str) -> str:
    """Resolve a deployment catalog ID, never a client-supplied model name."""
    if kind not in _EFFORT:
        raise ValueError("Unknown agent task kind")
    catalog = process_model_catalog()
    pinned = get_settings().agent_models.get(kind)
    if pinned:
        # A broken pin must be visible rather than silently changing providers.
        return catalog.resolve(pinned).id
    default = catalog.resolve(None)
    openai = [m for m in catalog.available() if catalog.endpoint(m).kind == "openai"]
    if not openai:
        return default.id
    # Prefer the deployment default when multiple aliases match equally well.
    return min(
        openai,
        key=lambda m: (m.reasoning_effort != _EFFORT[kind], m.id != default.id),
    ).id


async def usage(db: Any, principal: Principal) -> dict[str, int]:
    require_agent_access(principal)
    since = datetime.now(_TAIPEI).replace(hour=0, minute=0, second=0, microsecond=0)
    return {
        "tokens_today": await agent_budget.tokens_since(db, principal, since),
        "token_limit": get_settings().agent_daily_tokens,
    }


async def check_budget(db: Any, principal: Principal, *, task: bool = True) -> None:
    """Call inside the transaction creating the run, after idempotency checks."""
    require_agent_access(principal)
    await agent_budget.lock_owner(db, principal)
    # With no daily cap, avoid summing the ledger on every turn and delegation.
    if get_settings().agent_daily_tokens > 0:
        balance = await usage(db, principal)
        if balance["tokens_today"] >= balance["token_limit"]:
            raise AgentLimitExceeded("Daily token limit reached")
    # Background work and foreground turns have independent queue limits.
    kind = SessionKind.TASK if task else SessionKind.AGENT
    if await agent_budget.active_count(db, principal, kind) >= get_settings().agent_active_tasks:
        raise AgentLimitExceeded("Active run limit reached")
