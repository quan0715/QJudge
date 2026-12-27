"""Routes for the caller's single persistent agent conversation."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, StringConstraints

from api.dependencies import current_bearer_token, current_principal, get_agent_session_service
from api.errors import ERROR_RESPONSES
from api.schemas import (
    AgentSessionMessagesResponse,
    AgentSessionResponse,
    MessageResponse,
    PageContext,
)
from domain.models import Principal, RunStatus

router = APIRouter(
    prefix="/v1/agent-session", tags=["agent-session"], responses=ERROR_RESPONSES
)


@router.post("", response_model=AgentSessionResponse)
async def open_agent_session(
    principal: Annotated[Principal, Depends(current_principal)],
    service: Annotated[Any, Depends(get_agent_session_service)],
) -> AgentSessionResponse:
    return AgentSessionResponse.from_domain(await service.open(principal))


class ConfirmRestart(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_session_id: UUID


@router.get("/identity")
async def agent_session_identity(
    principal: Annotated[Principal, Depends(current_principal)],
    service: Annotated[Any, Depends(get_agent_session_service)],
) -> dict[str, UUID | None]:
    return {"session_id": await service.identity(principal)}


@router.post("/restart", response_model=AgentSessionResponse)
async def restart_agent_session(
    principal: Annotated[Principal, Depends(current_principal)],
    service: Annotated[Any, Depends(get_agent_session_service)],
    confirmation: ConfirmRestart | None = None,
) -> AgentSessionResponse:
    detail = await service.restart(
        principal, expected_session_id=confirmation.expected_session_id if confirmation else None,
    )
    return AgentSessionResponse.from_domain(detail)


@router.get("/messages", response_model=AgentSessionMessagesResponse)
async def list_agent_session_messages(
    before: Annotated[int, Query(ge=1)],
    principal: Annotated[Principal, Depends(current_principal)],
    service: Annotated[Any, Depends(get_agent_session_service)],
) -> AgentSessionMessagesResponse:
    messages = await service.messages_before(principal, before)
    return AgentSessionMessagesResponse(
        messages=[MessageResponse.from_domain(message) for message in messages]
    )


TaskKind = Literal["generate", "revise", "verify", "translate", "grade", "analyze"]
RequestID = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class TaskRetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: RequestID


class TaskQuestion(BaseModel):
    question: str
    options: list[str]
    input_type: str
    pause_sequence: int


class AgentTaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session_id: UUID
    run_id: UUID
    kind: TaskKind
    title: str
    status: RunStatus
    model_id: str
    created_at: datetime
    updated_at: datetime
    page_context: PageContext | None = None
    error_code: str | None = None
    parent_session_id: UUID | None = None
    parent_run_id: UUID | None = None
    result_text: str | None = None
    result_truncated: bool = False
    pending_question: TaskQuestion | None = None


class AgentTaskListResponse(BaseModel):
    tasks: list[AgentTaskResponse]


def get_agent_task_service(request: Request) -> Any:
    return request.app.state.agent_task_service


TaskService = Annotated[Any, Depends(get_agent_task_service)]
Caller = Annotated[Principal, Depends(current_principal)]
Bearer = Annotated[str, Depends(current_bearer_token)]


@router.get("/tasks", response_model=AgentTaskListResponse)
async def list_agent_tasks(
    principal: Caller, service: TaskService, results_since: AwareDatetime | None = None,
) -> AgentTaskListResponse:
    return AgentTaskListResponse(tasks=await service.list_tasks(principal, results_since=results_since))


@router.get("/tasks/{session_id}", response_model=AgentSessionResponse)
async def get_agent_task(
    session_id: UUID, principal: Caller, service: TaskService,
) -> AgentSessionResponse:
    return AgentSessionResponse.from_domain(await service.detail(principal, session_id))


@router.get("/tasks/{session_id}/messages", response_model=AgentSessionMessagesResponse)
async def list_agent_task_messages(
    session_id: UUID, before: Annotated[int, Query(ge=1)], principal: Caller, service: TaskService,
) -> AgentSessionMessagesResponse:
    messages = await service.messages_before(principal, session_id, before)
    return AgentSessionMessagesResponse(
        messages=[MessageResponse.from_domain(message) for message in messages]
    )


@router.post("/tasks/{session_id}/retry", response_model=AgentTaskResponse, status_code=202)
async def retry_agent_task(
    session_id: UUID, body: TaskRetryRequest, principal: Caller, token: Bearer, service: TaskService,
) -> AgentTaskResponse:
    task = await service.retry(principal, session_id, token=token, request_id=body.request_id)
    return AgentTaskResponse.model_validate(task)
