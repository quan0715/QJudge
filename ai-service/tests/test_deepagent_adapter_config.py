"""Tests for DeepAgentAdapter skill/memory integration wiring."""

from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from deepagents.backends.composite import CompositeBackend
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.tools import StructuredTool

from domain.models import SessionKind
from infrastructure.agent import deepagent_adapter as runner_mod
from infrastructure.agent.deepagent_adapter import AgentCommand, AgentOperation


def _build_adapter(**kwargs):
    return runner_mod.DeepAgentAdapter(
        mcp_provider=MagicMock(),
        artifact_service=MagicMock(),
        checkpoint_store=MagicMock(),
        **kwargs,
    )


def test_summarization_middleware_is_patched():
    assert runner_mod._summarization_module.SummarizationMiddleware is runner_mod._SafeSummarizationMiddleware


def test_safe_summarization_config_adjusts_unsafe_fallback_trigger_for_gpt5():
    class _FakeModel:
        model_name = "gpt-5-nano"
        profile = None
        _qjudge_max_input_tokens = 400000
        _qjudge_summarization_trim_tokens = 12000

    kwargs = {
        "model": _FakeModel(),
        "trigger": ("tokens", 170000),
        "trim_tokens_to_summarize": None,
    }

    runner_mod._SafeSummarizationMiddleware._normalize_summarization_config(
        args=(),
        kwargs=kwargs,
    )

    assert kwargs["trigger"] == (
        "tokens",
        int(400000 * runner_mod.SUMMARIZATION_TRIGGER_FRACTION),
    )
    assert kwargs["trim_tokens_to_summarize"] == 12000


def test_safe_summarization_config_keeps_custom_safe_trigger():
    class _FakeModel:
        model_name = "gpt-5-nano"
        profile = {"max_input_tokens": 400000}

    kwargs = {
        "model": _FakeModel(),
        "trigger": ("tokens", 90000),
        "trim_tokens_to_summarize": 2000,
    }

    runner_mod._SafeSummarizationMiddleware._normalize_summarization_config(
        args=(),
        kwargs=kwargs,
    )

    assert kwargs["trigger"] == ("tokens", 90000)
    assert kwargs["trim_tokens_to_summarize"] == 2000


class _CaptureCreateDeepAgent:
    def __init__(self):
        self.kwargs = None

    def __call__(self, **kwargs):
        self.kwargs = kwargs
        return {"ok": True}


def _patch_builder_dependencies(monkeypatch):
    capture = _CaptureCreateDeepAgent()

    monkeypatch.setattr(runner_mod, "create_deep_agent", capture)
    monkeypatch.setattr(
        runner_mod,
        "_SafeSummarizationMiddleware",
        lambda *args, **kwargs: {"kind": "summarization", "kwargs": kwargs},
    )
    return capture


def test_build_agent_passes_default_skill_and_memory_paths(monkeypatch):
    capture = _patch_builder_dependencies(monkeypatch)
    runner = _build_adapter()

    runner._runner._build_agent(
        model="model:deepseek-flash",
        system_prompt=None,
        tools=[],
        event_queue=None,
    )

    assert capture.kwargs is not None
    assert capture.kwargs["model"] == "model:deepseek-flash"
    assert capture.kwargs["skills"] == ["/app/.deepagents/skills/"]
    assert capture.kwargs["memory"] == ["/app/.deepagents/AGENTS.md"]
    assert isinstance(capture.kwargs["backend"], CompositeBackend)
    permissions = capture.kwargs["permissions"]
    assert len(permissions) == 1
    assert permissions[0].operations == ["write"]
    assert permissions[0].paths == ["/app/.deepagents/**"]
    assert permissions[0].mode == "deny"


def test_build_agent_lets_teachers_edit_proposed_writes(monkeypatch):
    capture = _patch_builder_dependencies(monkeypatch)

    _build_adapter()._runner._build_agent(
        model="model:deepseek-flash", system_prompt=None, tools=[], event_queue=None
    )

    approval = capture.kwargs["middleware"][-1]
    assert approval.allowed_decisions == ["approve", "edit", "reject"]


def test_exam_tool_describes_drafts_only_in_workspace(monkeypatch):
    capture = _CaptureCreateDeepAgent()
    monkeypatch.setattr(runner_mod, "create_deep_agent", capture)
    runner = _build_adapter()._runner
    exam = StructuredTool.from_function(
        lambda action: action, name="qjudge_exam", description="Manage paper questions."
    )
    other = runner_mod.build_show_in_workspace_tool()

    runner._build_agent(None, None, [exam, other], session_kind=SessionKind.AGENT)
    draft, unchanged = capture.kwargs["tools"]
    assert unchanged is other
    assert draft.description != exam.description
    assert draft.description.endswith(exam.description)
    assert draft.name == exam.name
    assert draft.args_schema is exam.args_schema
    assert draft.func is exam.func

    runner._build_agent(None, None, [exam])
    assert capture.kwargs["tools"][0] is exam
    assert exam.description == "Manage paper questions."


def test_only_the_main_agent_has_delegation_tools(monkeypatch):
    capture = _CaptureCreateDeepAgent()
    monkeypatch.setattr(runner_mod, "create_deep_agent", capture)
    runner = _build_adapter()._runner
    tools = [
        StructuredTool.from_function(lambda action: action, name=name, description=name)
        for name in ("delegate_work", "list_agent_tasks", "qjudge_grading", "qjudge_results", "qjudge_exam")
    ]
    for kind in (SessionKind.AGENT, SessionKind.TASK):
        runner._build_agent(None, None, tools, session_kind=kind)
        parent = capture.kwargs["tools"]
        assert [tool.name for tool in parent] == (
            ["delegate_work", "list_agent_tasks", "qjudge_exam"]
            if kind is SessionKind.AGENT else ["qjudge_grading", "qjudge_results", "qjudge_exam"]
        )
        if kind is SessionKind.AGENT:
            assert parent[-1].args_schema["properties"]["action"]["enum"] == ["get"]
            assert "delegate_work" in capture.kwargs["system_prompt"]
            assert "batch_create" not in capture.kwargs["system_prompt"]
        else:
            assert "expected_revision" in parent[-1].description
            assert "batch_create" in capture.kwargs["system_prompt"]
        assert capture.kwargs["middleware"][-1].guard_question_versions is (kind is SessionKind.TASK)
        assert [t.name for t in capture.kwargs["subagents"][0]["tools"]] == (
            ["qjudge_exam"] if kind is SessionKind.AGENT else ["qjudge_grading", "qjudge_results", "qjudge_exam"]
        )


def test_build_agent_default_system_prompt_key_phrases(monkeypatch):
    capture = _patch_builder_dependencies(monkeypatch)
    runner = _build_adapter()

    runner._runner._build_agent(
        model="model:deepseek-flash",
        system_prompt=None,
        tools=[],
        event_queue=None,
    )

    prompt = capture.kwargs["system_prompt"]
    assert "寫入前先一句話說明預計變更" not in prompt
    assert "無關" in prompt
    assert "AGENTS.md" in prompt
    assert "qjudge-ta-protocol" in prompt


def test_build_agent_respects_custom_skill_and_memory_paths(monkeypatch):
    capture = _patch_builder_dependencies(monkeypatch)
    runner = _build_adapter(
        skills_paths=["/tmp/custom-skills"],
        memory_paths=["/tmp/custom-agents.md"],
    )

    runner._runner._build_agent(
        model="model:deepseek-flash",
        system_prompt="custom-prompt",
        tools=[],
        event_queue=None,
    )

    assert capture.kwargs is not None
    assert capture.kwargs["skills"] == ["/tmp/custom-skills"]
    assert capture.kwargs["memory"] == ["/tmp/custom-agents.md"]
    assert capture.kwargs["system_prompt"] == "custom-prompt"


def test_build_agent_warns_when_skill_or_memory_path_missing(monkeypatch, caplog):
    capture = _patch_builder_dependencies(monkeypatch)
    monkeypatch.setattr(runner_mod.logger, "disabled", False)
    missing_skill = "/tmp/definitely-missing-qjudge-skill-dir"
    missing_memory = "/tmp/definitely-missing-qjudge-agents.md"
    runner = _build_adapter(
        skills_paths=[missing_skill],
        memory_paths=[missing_memory],
    )

    with caplog.at_level(logging.WARNING, logger=runner_mod.__name__):
        runner._runner._build_agent(
            model="model:deepseek-flash",
            system_prompt=None,
            tools=[],
            event_queue=None,
        )

    assert capture.kwargs is not None
    warning_text = "\n".join(caplog.messages)
    assert f"DeepAgents path not found: {missing_skill}" in warning_text
    assert f"DeepAgents path not found: {missing_memory}" in warning_text


_WORKSPACE_GUIDE = runner_mod._GRADING_SOP_PATH.parents[2] / "WORKSPACE.md"
_ARTIFACT_TOOLS = [
    tool.name
    for tool in runner_mod.build_artifact_tools(
        session_id=uuid4(), run_id=uuid4(), artifact_service=MagicMock()
    )
]
_CHAT_TOOLS = [*_ARTIFACT_TOOLS, "ask_user", "suggest_next_actions"]
_CHAT_COMPACTION = (("fraction", 0.85), ("fraction", 0.10))


class _RunRecorder:
    """Execute runs through the real agent builder and keep what each one was given."""

    def __init__(self, monkeypatch, *, profile: dict[str, Any] | None) -> None:
        self.runs: dict[str, dict[str, Any]] = {}
        self._adapter = _build_adapter_with_ids()
        real_create = runner_mod.create_deep_agent
        real_init = runner_mod._SafeSummarizationMiddleware.__init__
        built: list[Any] = []

        def record_init(middleware, *args, **kwargs):
            real_init(middleware, *args, **kwargs)
            built.append(middleware)

        def record_create(**kwargs):
            built.clear()
            agent = real_create(**kwargs)
            return SimpleNamespace(
                agent=agent,
                tools=[tool.name for tool in kwargs["tools"]],
                prompt=kwargs["system_prompt"],
                subagent_prompt=kwargs["subagents"][0]["system_prompt"],
                # Every compaction in the run: the conversation and its subagents.
                compaction={(m._lc_helper.trigger, m._lc_helper.keep) for m in built},
                writers=[m._lc_helper._summary_chat_model for m in built],
            )

        async def record_stream(agent, agent_input, config, run_id, *args, **kwargs):
            self.runs[run_id] = agent
            await asyncio.sleep(0)
            yield {"type": "run_completed", "run_id": run_id}

        monkeypatch.setattr(runner_mod._SafeSummarizationMiddleware, "__init__", record_init)
        monkeypatch.setattr(runner_mod, "create_deep_agent", record_create)
        monkeypatch.setattr(self._adapter._runner, "_stream_events", record_stream)
        monkeypatch.setattr(runner_mod.agent_policy, "model_for", lambda role: "model")
        monkeypatch.setattr(
            runner_mod.ModelFactory, "create_model",
            staticmethod(lambda model_id=None: GenericFakeChatModel(messages=iter([]), profile=profile)),
        )

    async def execute(self, operation=AgentOperation.START, **kind) -> Any:
        command = AgentCommand(
            run_id=uuid4(), session_id=uuid4(), operation=operation,
            prompt="hello" if operation is AgentOperation.START else None,
            model_id="model", mcp_token="token",
            approval={"decision": "approve"} if operation is AgentOperation.APPROVE else None,
            answer="yes" if operation is AgentOperation.ANSWER else None,
            tool_policy={"allow_remote_tools": False},
            **kind,
        )
        async for _event in self._adapter.execute(command):
            pass
        return self.runs[str(command.run_id)]


def _build_adapter_with_ids():
    return runner_mod.DeepAgentAdapter(
        mcp_provider=MagicMock(),
        artifact_service=MagicMock(),
        checkpoint_store=SimpleNamespace(configurable=lambda session_id: {"thread_id": str(session_id)}),
    )


async def test_workspace_uses_separate_summary_writer_without_leaking_into_chat(monkeypatch):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 100_000})
    factory = runner_mod.ModelFactory.create_model
    writer = factory()
    monkeypatch.setattr(runner_mod.agent_policy, "model_for", lambda role: role)
    monkeypatch.setattr(
        runner_mod.ModelFactory, "create_model",
        staticmethod(lambda model_id: writer if model_id == "summarize" else factory()),
    )
    workspace, chat = await asyncio.gather(
        recorder.execute(session_kind=SessionKind.TASK), recorder.execute()
    )
    assert workspace.writers and all(model is writer for model in workspace.writers)
    assert chat.writers and all(model is not writer for model in chat.writers)


@pytest.mark.parametrize("kind", [{}, {"session_kind": SessionKind.CHAT}], ids=["default", "chat"])
@pytest.mark.parametrize(("profile", "compaction"), [
    ({"max_input_tokens": 1_000_000}, _CHAT_COMPACTION),
    (None, (("tokens", 170_000), ("messages", 6))),
])
async def test_chat_session_keeps_its_tools_prompt_and_compaction(monkeypatch, kind, profile, compaction):
    run = await _RunRecorder(monkeypatch, profile=profile).execute(**kind)

    assert run.tools == _CHAT_TOOLS
    assert run.prompt == runner_mod._DEFAULT_SYSTEM_PROMPT
    assert run.compaction == {compaction}


@pytest.mark.parametrize("operation", [AgentOperation.START, AgentOperation.APPROVE, AgentOperation.ANSWER])
@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK])
async def test_agent_session_adds_the_workspace_tool_guide_and_earlier_compaction(monkeypatch, operation, kind):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 1_000_000})

    run = await recorder.execute(operation, session_kind=kind)

    guide = _WORKSPACE_GUIDE.read_text(encoding="utf-8").strip()
    assert guide.startswith("# 工作區")
    assert run.tools == [*_CHAT_TOOLS, "show_in_workspace"]
    assert run.prompt == f"{runner_mod._DEFAULT_SYSTEM_PROMPT}\n\n{guide}"
    assert guide not in run.subagent_prompt
    assert {trigger for trigger, _keep in run.compaction} == {("tokens", 80_000)}


@pytest.mark.parametrize(("profile", "trigger"), [
    ({"max_input_tokens": 64_000}, 44_800),
    (None, 80_000),
])
async def test_agent_session_compacts_by_the_model_limit(monkeypatch, profile, trigger):
    run = await _RunRecorder(monkeypatch, profile=profile).execute(session_kind=SessionKind.AGENT)

    assert {trigger for trigger, _keep in run.compaction} == {("tokens", trigger)}


async def test_agent_run_leaves_later_and_parallel_chat_runs_unchanged(monkeypatch):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 1_000_000})
    kinds = [SessionKind.AGENT, SessionKind.CHAT]

    in_turn = [
        await asyncio.create_task(recorder.execute(session_kind=kind)) for kind in kinds
    ]
    together = await asyncio.gather(
        *(recorder.execute(session_kind=kind) for kind in kinds)
    )

    for agent, chat in (in_turn, together):
        assert {trigger for trigger, _keep in agent.compaction} == {("tokens", 80_000)}
        assert chat.compaction == {_CHAT_COMPACTION}
        assert chat.tools == _CHAT_TOOLS
        assert chat.prompt == runner_mod._DEFAULT_SYSTEM_PROMPT


async def test_failed_agent_build_leaves_the_next_chat_run_unchanged(monkeypatch):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 1_000_000})
    with monkeypatch.context() as patch:
        patch.setattr(runner_mod, "create_deep_agent", MagicMock(side_effect=RuntimeError("build failed")))
        with pytest.raises(RuntimeError, match="build failed"):
            await recorder.execute(session_kind=SessionKind.AGENT)

    assert (await recorder.execute()).compaction == {_CHAT_COMPACTION}


@pytest.mark.parametrize("content", [None, "  \n"])
async def test_agent_session_needs_its_workspace_guide(monkeypatch, tmp_path, content):
    guide = tmp_path / "WORKSPACE.md"
    if content is not None:
        guide.write_text(content, encoding="utf-8")
    monkeypatch.setattr(runner_mod, "_WORKSPACE_GUIDE_PATH", guide)
    recorder = _RunRecorder(monkeypatch, profile=None)

    with pytest.raises(RuntimeError, match="Workspace guide"):
        await recorder.execute(session_kind=SessionKind.AGENT)
    assert (await recorder.execute()).tools == _CHAT_TOOLS
