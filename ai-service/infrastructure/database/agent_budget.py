"""Owner-scoped admission counters. Always read from the run ledger."""
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from domain.models import Principal, RunStatus, SessionKind
from infrastructure.database.models import RunRow, SessionRow


async def lock_owner(db: AsyncSession, principal: Principal) -> None:
    # Serialize check + enqueue across API and worker transactions. A lock on
    # one session alone cannot protect a teacher creating a new task session.
    key = f"qjudge:agent:budget:{principal.issuer}:{principal.subject}"
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0))))


async def tokens_since(db: AsyncSession, principal: Principal, since: datetime) -> int:
    # Archiving a session cannot reset the budget.
    amount = await db.scalar(
        select(func.sum(RunRow.input_tokens + RunRow.output_tokens))
        .join(SessionRow, SessionRow.session_id == RunRow.session_id)
        .where(
            SessionRow.owner_issuer == principal.issuer,
            SessionRow.owner_subject == principal.subject,
            SessionRow.kind.in_((SessionKind.AGENT.value, SessionKind.TASK.value)),
            RunRow.started_at >= since,
        )
    )
    return int(amount or 0)


async def active_count(db: AsyncSession, principal: Principal, kind: SessionKind) -> int:
    count = await db.scalar(
        select(func.count(RunRow.run_id))
        .join(SessionRow, SessionRow.session_id == RunRow.session_id)
        .where(
            SessionRow.owner_issuer == principal.issuer,
            SessionRow.owner_subject == principal.subject,
            SessionRow.kind == kind.value,
            RunRow.status.in_((
                RunStatus.QUEUED.value,
                RunStatus.RUNNING.value,
                RunStatus.AWAITING_APPROVAL.value,
                RunStatus.AWAITING_USER_ANSWER.value,
            )),
        )
    )
    return int(count or 0)
