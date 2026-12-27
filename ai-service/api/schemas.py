"""Canonical public request and response DTOs."""

from __future__ import annotations

import base64
import binascii
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from application.artifacts import is_valid_content_type
from domain.task_manifest import RUN_TASK_MANIFEST
from domain.models import (
    AgentSessionDetail,
    Artifact,
    Message,
    Run,
    Session,
    SessionDetail,
    UsageSummary,
)


class _PublicSessionInput(BaseModel):
    """Clients cannot supply the authority attached by a parent worker."""

    @model_validator(mode="before")
    @classmethod
    def reject_delegation_fields(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        for source in (data, data.get("context")):
            if not isinstance(source, dict):
                continue
            if ({"agent_task", "task_scope", RUN_TASK_MANIFEST}.intersection(source)
                    or source.get("kind") in ("agent", "task")
                    or source.get("session_kind") in ("agent", "task")):
                raise ValueError("Only the main agent can delegate tasks")
            manifest = source.get("task_manifest")
            if isinstance(manifest, dict):
                policy = manifest.get("tool_policy")
                if (str(manifest.get("task_type", "")).startswith("agent.")
                        or isinstance(policy, dict) and "task_scope" in policy):
                    raise ValueError("Agent task manifests are assigned by the server")
        return data


class CreateSessionRequest(_PublicSessionInput):
    context: dict[str, Any] = Field(default_factory=dict)


class UpdateSessionRequest(_PublicSessionInput):
    title: str | None = Field(default=None, min_length=1, max_length=100)
    context: dict[str, Any] | None = None
    context_mode: Literal["merge", "replace"] = "merge"

    @model_validator(mode="after")
    def has_update(self) -> Self:
        if self.title is None and self.context is None:
            raise ValueError("title or context is required")
        return self


class SessionResponse(BaseModel):
    session_id: UUID
    title: str
    context: dict[str, Any]
    created_at: datetime
    updated_at: datetime
    message_count: int

    @classmethod
    def from_domain(cls, session: Session) -> "SessionResponse":
        return cls(
            session_id=session.id,
            title=session.title,
            context=dict(session.context),
            created_at=session.created_at,
            updated_at=session.updated_at,
            message_count=session.message_count,
        )


class MessageResponse(BaseModel):
    session_id: UUID
    ordinal: int
    run_id: UUID | None
    role: str
    content: str
    metadata: dict[str, Any]
    created_at: datetime | None

    @classmethod
    def from_domain(cls, message: Message) -> "MessageResponse":
        return cls(
            session_id=message.session_id,
            ordinal=message.ordinal,
            run_id=message.run_id,
            role=message.role,
            content=message.content,
            metadata={k: v for k, v in message.metadata.items() if k != RUN_TASK_MANIFEST},
            created_at=message.created_at,
        )


class SessionDetailResponse(SessionResponse):
    messages: list[MessageResponse]

    @classmethod
    def from_domain(cls, detail: SessionDetail) -> "SessionDetailResponse":
        session = detail.session
        return cls(
            session_id=session.id,
            title=session.title,
            context=dict(session.context),
            created_at=detail.created_at or session.created_at,
            updated_at=detail.updated_at or session.updated_at,
            message_count=len(detail.messages),
            messages=[MessageResponse.from_domain(message) for message in detail.messages],
        )


class SessionListResponse(BaseModel):
    count: int
    next: str | None = None
    previous: str | None = None
    results: list[SessionResponse]


PageContextIdText = Annotated[str, StringConstraints(min_length=1, max_length=64)]


class PageContextSegment(BaseModel):
    type: Literal["classroom", "contest", "problem"]
    label: str = Field(min_length=1, max_length=200)
    ids: dict[PageContextIdText, PageContextIdText] = Field(max_length=4)


class PageContext(BaseModel):
    path: str = Field(max_length=500)
    segments: list[PageContextSegment] = Field(min_length=1, max_length=3)

    @field_validator("segments")
    @classmethod
    def segment_types_are_unique(
        cls, segments: list[PageContextSegment]
    ) -> list[PageContextSegment]:
        types = [segment.type for segment in segments]
        if len(set(types)) != len(types):
            raise ValueError("segment types must be unique")
        return segments


class StartRunRequest(_PublicSessionInput):
    message: str = Field(min_length=1, max_length=100_000)
    model_id: str | None = Field(default=None, min_length=1, max_length=50)
    page_context: PageContext | None = None


class ApprovalDecision(StrEnum):
    APPROVE = "approve"
    REJECT = "reject"


class ApproveCallDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["approve"]


class EditCallDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["edit"]
    args: dict[str, Any]


class RejectCallDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["reject"]
    message: str | None = Field(default=None, max_length=10_000)


CallDecision = Annotated[
    ApproveCallDecision | EditCallDecision | RejectCallDecision,
    Field(discriminator="type"),
]


class ApproveRunRequest(BaseModel):
    """One decision for every pending call, or one decision per call.

    `pause_sequence` is the sequence of the `awaiting_approval` event that
    `decisions` answer.
    """

    decision: ApprovalDecision | None = None
    decisions: list[CallDecision] | None = Field(default=None, min_length=1)
    pause_sequence: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def exactly_one_form(self) -> Self:
        if (self.decision is None) == (self.decisions is None):
            raise ValueError("send either decision or decisions")
        if (self.decisions is None) != (self.pause_sequence is None):
            raise ValueError("pause_sequence is required with decisions only")
        return self


class AnswerRunRequest(BaseModel):
    pause_sequence: int | None = Field(default=None, ge=1)
    answer: str = Field(min_length=1, max_length=100_000)


class RunResponse(BaseModel):
    run_id: UUID
    session_id: UUID
    status: str
    kind: str
    model_id: str
    last_sequence: int
    cancel_requested: bool
    error_code: str | None
    error_message: str | None
    pause_payload: dict[str, Any]
    input_tokens: int
    output_tokens: int

    @classmethod
    def from_domain(cls, run: Run) -> "RunResponse":
        return cls(
            run_id=run.id,
            session_id=run.session_id,
            status=run.status.value,
            kind=run.kind.value,
            model_id=run.model_id,
            last_sequence=run.last_sequence,
            cancel_requested=run.cancel_requested,
            error_code=run.error_code,
            error_message=run.error_message,
            pause_payload=dict(run.pause_payload),
            input_tokens=run.usage.input_tokens,
            output_tokens=run.usage.output_tokens,
        )


class AgentSessionResponse(BaseModel):
    session_id: UUID
    created_at: datetime
    updated_at: datetime
    messages: list[MessageResponse]
    active_run: RunResponse | None

    @classmethod
    def from_domain(cls, detail: AgentSessionDetail) -> "AgentSessionResponse":
        return cls(
            session_id=detail.session.id,
            created_at=detail.session.created_at,
            updated_at=detail.session.updated_at,
            messages=[MessageResponse.from_domain(message) for message in detail.messages],
            active_run=(
                RunResponse.from_domain(detail.active_run)
                if detail.active_run is not None
                else None
            ),
        )


class AgentSessionMessagesResponse(BaseModel):
    messages: list[MessageResponse]


class RunListResponse(BaseModel):
    count: int
    next: str | None = None
    previous: str | None = None
    results: list[RunResponse]


class ArtifactCreateRequest(BaseModel):
    session_id: UUID
    produced_by_run_id: UUID | None = None
    step: str
    filename: str
    content_type: str
    content_base64: str
    metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("content_type")
    @classmethod
    def valid_content_type(cls, value: str) -> str:
        if not is_valid_content_type(value):
            raise ValueError("content_type must be a valid MIME type")
        return value

    @field_validator("content_base64")
    @classmethod
    def valid_base64(cls, value: str) -> str:
        try:
            base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("content_base64 must be valid base64") from exc
        return value

    def decoded_content(self) -> bytes:
        return base64.b64decode(self.content_base64, validate=True)


class ArtifactResponse(BaseModel):
    artifact_id: UUID
    session_id: UUID
    produced_by_run_id: UUID | None
    step: str
    filename: str
    content_type: str
    size_bytes: int
    checksum: str
    metadata: dict[str, Any]
    created_at: datetime | None
    updated_at: datetime | None

    @classmethod
    def from_domain(cls, artifact: Artifact) -> "ArtifactResponse":
        return cls(
            artifact_id=artifact.id,
            session_id=artifact.session_id,
            produced_by_run_id=artifact.produced_by_run_id,
            step=artifact.step,
            filename=artifact.filename,
            content_type=artifact.content_type,
            size_bytes=artifact.size_bytes,
            checksum=artifact.checksum,
            metadata=dict(artifact.metadata),
            created_at=artifact.created_at,
            updated_at=artifact.updated_at,
        )


class ArtifactListResponse(BaseModel):
    count: int
    next: str | None = None
    previous: str | None = None
    results: list[ArtifactResponse]


class ModelInfo(BaseModel):
    model_id: str
    display_name: str
    description: str
    is_default: bool


class ModelsResponse(BaseModel):
    models: list[ModelInfo]


class UsageResponse(BaseModel):
    total_input_tokens: int
    total_output_tokens: int
    total_runs: int
    updated_at: datetime | None

    @classmethod
    def from_domain(cls, usage: UsageSummary) -> "UsageResponse":
        return cls(
            total_input_tokens=usage.total_input_tokens,
            total_output_tokens=usage.total_output_tokens,
            total_runs=usage.total_runs,
            updated_at=usage.updated_at,
        )


class LiveResponse(BaseModel):
    status: str = "ok"


class ReadyResponse(BaseModel):
    status: str
    checks: dict[str, str]
