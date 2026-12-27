from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from api.dependencies import current_principal
from api.errors import ERROR_RESPONSES
from domain.agent_access import agent_enabled, require_agent_access
from domain.models import Principal
from infrastructure.database.agent_preferences import preferences

router = APIRouter(prefix="/v1/agent-session", tags=["agent-session"], responses=ERROR_RESPONSES)
Owner = Annotated[Principal, Depends(current_principal)]


def check_access(principal: Owner) -> None:
    require_agent_access(principal)


class PreferencePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    instructions: str = Field(default="", max_length=2000)


class PreferenceView(PreferencePatch):
    tokens_today: int
    token_limit: int


@router.get("/access")
async def access(principal: Owner) -> dict[str, bool]:
    return {"allowed": agent_enabled(principal)}


async def _view(request: Request, principal: Principal, patch: PreferencePatch | None = None):
    from application.agent_policy import usage

    require_agent_access(principal)
    changes = patch.model_dump(mode="json", exclude_unset=True) if patch else None
    async with request.app.state.agent_db() as db, db.begin():
        row = await preferences(db, principal, changes)
        return PreferenceView(
            instructions=row.instructions if row else "",
            **await usage(db, principal),
        )


@router.get("/preferences")
async def read_preferences(request: Request, principal: Owner) -> PreferenceView:
    return await _view(request, principal)


@router.patch("/preferences")
async def change_preferences(body: PreferencePatch, request: Request, principal: Owner) -> PreferenceView:
    return await _view(request, principal, body)
