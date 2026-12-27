"""The tool that puts an exam and its findings in the agent workspace."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

from infrastructure.agent.deepagent_adapter import DeepAgentAdapter
from infrastructure.agent.workspace_tool import build_show_in_workspace_tool

NOW = datetime(2026, 12, 25, tzinfo=UTC)
FIELDS = ["question_type", "prompt", "options", "correct_answer", "explanation", "score"]


class ScriptedModel(GenericFakeChatModel):
    seen: list[Any] = []

    def bind_tools(self, tools: Any, **kwargs: Any) -> ScriptedModel:
        return self

    def _generate(self, messages: Any, *args: Any, **kwargs: Any) -> Any:
        self.seen.append(list(messages))
        return super()._generate(messages, *args, **kwargs)


async def test_workspace_tool_returns_findings_with_a_timestamp():
    tool = build_show_in_workspace_tool(now=lambda: NOW)
    result = await tool.ainvoke({"contest_id": "c1", "findings": [
        {"question_id": "q2", "field": "score", "message": "配分偏高"},
        {"question_id": "q3", "field": "nope", "message": "x"},
    ]})
    assert result == {"workspace": {
        "contest_id": "c1", "question_id": None, "shown_at": "2026-12-25T00:00:00+00:00",
        "findings": [{"question_id": "q2", "field": "score", "message": "配分偏高"}],
    }}


@pytest.mark.parametrize(("findings", "expected"), [
    ({}, None), ({"findings": None}, None), ({"findings": []}, []),
], ids=["omitted", "null", "checked"])
async def test_only_showing_differs_from_checked_without_problems(findings, expected):
    tool = build_show_in_workspace_tool(now=lambda: NOW)

    result = await tool.ainvoke({"contest_id": "c1", "question_id": "q2", **findings})

    assert result["workspace"]["question_id"] == "q2"
    assert result["workspace"]["findings"] == expected


@pytest.mark.parametrize("field", FIELDS)
async def test_workspace_tool_accepts_every_question_field(field):
    finding = {"question_id": "q1", "field": field, "message": "x"}

    result = await build_show_in_workspace_tool().ainvoke(
        {"contest_id": "c1", "findings": [finding]}
    )

    assert result["workspace"]["findings"] == [finding]


async def test_workspace_tool_defaults_to_the_current_utc_time():
    before = datetime.now(UTC)

    result = await build_show_in_workspace_tool().ainvoke({"contest_id": "c1"})

    shown_at = datetime.fromisoformat(result["workspace"]["shown_at"])
    assert shown_at.utcoffset() == timedelta(0)
    assert before <= shown_at <= datetime.now(UTC)


def test_model_sees_the_allowed_finding_fields():
    schema = convert_to_openai_tool(build_show_in_workspace_tool())["function"]

    parameters = schema["parameters"]
    assert schema["name"] == "show_in_workspace"
    assert parameters["required"] == ["contest_id"]
    findings = next(
        option for option in parameters["properties"]["findings"]["anyOf"]
        if option.get("type") == "array"
    )
    assert findings["items"]["properties"]["field"]["enum"] == FIELDS
    assert sorted(findings["items"]["required"]) == ["field", "message", "question_id"]


async def _run_in_agent(args: dict[str, Any], *, delegated: bool = False) -> ToolMessage:
    """Let an agent, or its subagent, call the tool and return what it got back."""
    show = AIMessage(content="", tool_calls=[{
        "name": "show_in_workspace", "id": "show", "args": args,
    }])
    delegate = AIMessage(content="", tool_calls=[{
        "name": "task", "id": "task",
        "args": {"description": "檢查考卷", "subagent_type": "general-purpose"},
    }])
    script = [show, AIMessage(content="完成")]
    if delegated:
        script = [delegate, *script, AIMessage(content="完成")]
    adapter = DeepAgentAdapter(
        mcp_provider=MagicMock(), artifact_service=MagicMock(), checkpoint_store=MagicMock(),
        skills_paths=[], memory_paths=[],
    )
    model = ScriptedModel(disable_streaming=True, messages=iter(script), seen=[])
    agent = adapter._runner._build_agent(
        model=model,
        system_prompt=None,
        tools=[build_show_in_workspace_tool(now=lambda: NOW)],
    )

    result = await agent.ainvoke({"messages": [{"role": "user", "content": "看期中考"}]})

    assert "__interrupt__" not in result
    assert result["messages"][-1].content == "完成"
    return next(
        message for messages in model.seen for message in messages
        if isinstance(message, ToolMessage) and message.tool_call_id == "show"
    )


@pytest.mark.parametrize("delegated", [False, True])
async def test_workspace_tool_runs_without_approval(delegated):
    shown = await _run_in_agent({"contest_id": "c1"}, delegated=delegated)

    assert shown.status == "success"
    assert json.loads(shown.content)["workspace"]["contest_id"] == "c1"


async def test_only_invalid_findings_return_an_error_instead_of_nothing_found():
    shown = await _run_in_agent({"contest_id": "c1", "findings": [
        {"question_id": "q2", "field": "points", "message": "配分偏高"},
        {"question_id": "q3", "field": "nope", "message": "x"},
    ]})

    assert shown.status == "error"
    assert "workspace" not in shown.content
    for field in FIELDS:
        assert field in shown.content


async def test_settings_have_no_question_or_paper_findings():
    from langchain_core.tools import ToolException

    tool = build_show_in_workspace_tool(now=lambda: NOW)
    args = {"workbench": "exam", "contest_id": "c1"}
    assert await tool.ainvoke(args) == {"workspace": {**args, "shown_at": NOW.isoformat()}}
    for paper_args in ({"question_id": "q2"}, {"findings": []}):
        with pytest.raises(ToolException, match="paper"):
            await tool.ainvoke({**args, **paper_args})
