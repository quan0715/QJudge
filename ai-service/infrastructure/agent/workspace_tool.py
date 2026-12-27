"""LangChain tool: show an exam question and its findings in the workspace.

Like ``suggest_next_actions``, this tool does not interrupt the agent and
writes nothing. The frontend reads the result from ``tool_call_finished``.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, Literal

from langchain_core.tools import StructuredTool, ToolException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

FINDING_FIELDS = (
    "question_type",
    "prompt",
    "options",
    "correct_answer",
    "explanation",
    "score",
)


def utc_now() -> datetime:
    return datetime.now(UTC)


class _Finding(BaseModel):
    question_id: str = Field(description="ID of the question that has the problem.")
    # Advertised to the model but not validated: one unknown field must not
    # cost the teacher the other findings.
    field: str = Field(
        description="The one question field the problem is in.",
        json_schema_extra={"enum": list(FINDING_FIELDS)},
    )
    message: str = Field(description="The problem, in one short sentence.")


class _ShowInWorkspaceInput(BaseModel):
    contest_id: str = Field(description="ID of the exam to show.")
    workbench: Literal["exam", "paper"] = Field(
        default="paper", description="Use exam for settings and paper for questions."
    )
    question_id: str | None = Field(
        default=None, description="ID of the question to show first."
    )
    findings: list[_Finding] | None = Field(
        default=None,
        description=(
            "Problems found while checking the exam. Pass an empty list when the "
            "check found none; omit it when only showing the exam."
        ),
    )


def build_show_in_workspace_tool(
    now: Callable[[], datetime] = utc_now,
) -> StructuredTool:
    """Return a ``StructuredTool`` that opens an exam in the teacher's workspace."""

    async def _show_in_workspace(
        contest_id: str,
        question_id: str | None = None,
        findings: list[_Finding] | None = None,
        workbench: Literal["exam", "paper"] = "paper",
    ) -> dict[str, Any]:
        if workbench == "exam":
            if question_id is not None or findings is not None:
                raise ToolException("Use the paper workbench for questions and findings.")
            return {"workspace": {
                "workbench": "exam",
                "contest_id": contest_id,
                "shown_at": now().isoformat(),
            }}

        # None means "only show the exam"; an empty list means "nothing found".
        accepted: list[dict[str, Any]] | None = None
        if findings is not None:
            accepted = [f.model_dump() for f in findings if f.field in FINDING_FIELDS]
            ignored = [f.field for f in findings if f.field not in FINDING_FIELDS]
            if ignored and not accepted:
                raise ToolException(
                    "No finding was accepted because of unknown fields: "
                    f"{', '.join(ignored)}. Use one of: {', '.join(FINDING_FIELDS)}."
                )
            if ignored:
                logger.warning("Findings with unknown fields ignored: %s", ignored)

        return {
            "workspace": {
                "contest_id": contest_id,
                "question_id": question_id,
                "findings": accepted,
                # Messages are stamped when the run starts, so only this tells
                # whether a question was saved after its problem was reported.
                "shown_at": now().isoformat(),
            }
        }

    return StructuredTool.from_function(
        coroutine=_show_in_workspace,
        name="show_in_workspace",
        description=(
            "Open exam settings for any contest or show its written paper, "
            "optionally at one question, and report the problems you found. "
            "Each finding names one question and one of its fields. "
            "The result lists the findings that were accepted. "
            "This does not change the exam."
        ),
        args_schema=_ShowInWorkspaceInput,
    )
