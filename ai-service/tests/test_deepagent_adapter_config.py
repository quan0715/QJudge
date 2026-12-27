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

    approval = _approval(capture.kwargs)
    assert set(approval.allowed_decisions) == {"approve", "edit", "reject"}


def _approval(config):
    (approval,) = (
        middleware for middleware in config["middleware"]
        if isinstance(middleware, runner_mod.ActionAwareHITLMiddleware)
    )
    return approval


@pytest.fixture
def guides(tmp_path, monkeypatch):
    workspace = tmp_path / "WORKSPACE.md"
    markers = SimpleNamespace(workspace=str(uuid4()), orchestrator=str(uuid4()))
    workspace.write_text(markers.workspace, encoding="utf-8")
    workspace.with_name("ORCHESTRATOR.md").write_text(markers.orchestrator, encoding="utf-8")
    monkeypatch.setattr(runner_mod, "_WORKSPACE_GUIDE_PATH", workspace)
    return markers


@pytest.mark.parametrize("name", ["WORKSPACE.md", "ORCHESTRATOR.md"])
def test_deployed_guides_are_readable_and_nonempty(name):
    assert runner_mod._WORKSPACE_GUIDE_PATH.with_name(name).read_text(encoding="utf-8").strip()


def test_exam_tool_describes_drafts_only_in_workspace(monkeypatch):
    capture = _CaptureCreateDeepAgent()
    monkeypatch.setattr(runner_mod, "create_deep_agent", capture)
    runner = _build_adapter()._runner
    exam = StructuredTool.from_function(
        lambda action: action, name="qjudge_exam", description="Manage paper questions."
    )
    other = runner_mod.build_show_in_workspace_tool()

    original = exam.description
    runner._build_agent(None, None, [exam, other], session_kind=SessionKind.AGENT)
    tools = {tool.name: tool for tool in capture.kwargs["tools"]}
    draft = tools[exam.name]
    assert tools[other.name] is other
    assert draft.description != exam.description
    assert draft.description.strip()
    assert draft.name == exam.name
    assert draft.args_schema is exam.args_schema
    assert draft.func is exam.func

    runner._build_agent(None, None, [exam])
    assert capture.kwargs["tools"] == [exam]
    assert exam.description == original


def test_only_the_main_agent_has_delegation_tools(monkeypatch, guides):
    capture = _CaptureCreateDeepAgent()
    monkeypatch.setattr(runner_mod, "create_deep_agent", capture)
    runner = _build_adapter()._runner
    delegation = {"delegate_work", "list_agent_tasks"}
    student_data = {"qjudge_grading", "qjudge_results", "qjudge_appeals"}

    def exam_action(action: str, contest_id: str, question_id: str, expected_revision: str | None = None):
        return action

    exam = StructuredTool.from_function(exam_action, name="qjudge_exam", description=exam_action.__name__)
    tools = [
        exam,
        *(StructuredTool.from_function(lambda action: action, name=name, description=name)
          for name in delegation | student_data),
    ]
    for kind in (SessionKind.AGENT, SessionKind.TASK):
        runner._build_agent(None, None, tools, session_kind=kind)
        config = capture.kwargs
        parent = {tool.name: tool for tool in config["tools"]}
        main = kind is SessionKind.AGENT
        assert set(parent) == {exam.name} | (delegation if main else student_data)
        assert len(parent) == len(config["tools"])
        assert _approval(config).guard_question_versions is (kind is SessionKind.TASK)

        schema = parent[exam.name].args_schema
        if main:
            assert set(schema["properties"]["action"]["enum"]) == {"get"}
            assert set(schema["required"]) == {"action", "contest_id", "question_id"}
            assert set(schema["properties"]) == set(schema["required"])
            assert schema["additionalProperties"] is False
        else:
            assert schema is exam.args_schema
            assert "expected_revision" in schema.model_fields

        selected, excluded = (
            (guides.orchestrator, guides.workspace) if main else (guides.workspace, guides.orchestrator)
        )
        assert selected in config["system_prompt"]
        assert excluded not in config["system_prompt"]
        assert config["subagents"]
        for child in config["subagents"]:
            assert {tool.name for tool in child["tools"]} == set(parent) - delegation
            assert guides.workspace not in child["system_prompt"]
            assert guides.orchestrator not in child["system_prompt"]
            assert any(isinstance(m, runner_mod.SubagentWriteGuardMiddleware) for m in child["middleware"])


def test_default_prompt_is_used_without_workspace_instructions(monkeypatch, guides):
    capture = _patch_builder_dependencies(monkeypatch)
    fallback = str(uuid4())
    monkeypatch.setattr(runner_mod, "_DEFAULT_SYSTEM_PROMPT", fallback)
    _build_adapter()._runner._build_agent(model=None, system_prompt=None, tools=[])
    prompt = capture.kwargs["system_prompt"]
    assert fallback in prompt
    assert guides.workspace not in prompt and guides.orchestrator not in prompt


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
    for path in (missing_skill, missing_memory):
        assert any(record.levelno >= logging.WARNING and path in record.getMessage() for record in caplog.records)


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
                subagent_prompts=[child["system_prompt"] for child in kwargs["subagents"]],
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


@pytest.mark.parametrize("kind", ["verify", "revise"])
async def test_verification_executes_directly_without_the_deepagents_task_tool(monkeypatch, kind, guides):
    from langgraph.checkpoint.memory import InMemorySaver

    bound = []

    def bind_tools(self, tools, **kwargs):
        bound.append({tool.name for tool in tools})
        return self

    model = GenericFakeChatModel(messages=iter(["done"]))
    monkeypatch.setattr(GenericFakeChatModel, "bind_tools", bind_tools)
    monkeypatch.setattr(runner_mod.agent_policy, "model_for", lambda role: "model")
    monkeypatch.setattr(runner_mod.ModelFactory, "create_model", staticmethod(lambda model_id: model))
    runner = _build_adapter(skills_paths=[], memory_paths=[])._runner
    runner._checkpointer = InMemorySaver()
    command = AgentCommand(
        run_id=uuid4(), session_id=uuid4(), operation=AgentOperation.START,
        prompt="check", model_id="model", mcp_token="", approval=None, answer=None,
        session_kind=SessionKind.TASK, tool_policy={"task_scope": {"kind": kind, "direct_verify": True}},
    )
    tools = [StructuredTool.from_function(lambda action: action, name=name, description=name)
             for name in ("delegate_work", "qjudge_coding_problems")]
    events = [event async for event in runner.execute(
        command=command, tools=tools,
        configurable={"thread_id": str(command.session_id), "run_id": str(command.run_id)},
    )]
    assert events[-1]["type"] == "run_completed"
    assert bound and all("qjudge_coding_problems" in names and "delegate_work" not in names for names in bound)
    assert all(("task" in names) == (kind != "verify") for names in bound)


@pytest.mark.parametrize("legacy", [True, False], ids=["nested", "direct"])
async def test_verify_resumes_a_question_on_the_original_graph(monkeypatch, guides, legacy):
    from dataclasses import replace

    from langchain_core.messages import AIMessageChunk, ToolMessage
    from langchain_core.outputs import ChatGenerationChunk
    from langgraph.checkpoint.memory import InMemorySaver

    prompt, question, answer = (str(uuid4()) for _ in range(3))
    received, bound = [], []

    class NestedQuestion(GenericFakeChatModel):
        def bind_tools(self, tools, **kwargs):
            bound.append({tool.name for tool in tools})
            return self

        async def _astream(self, messages, **kwargs):
            last = messages[-1]
            if isinstance(last, ToolMessage):
                if last.name == "ask_user":
                    received.append(last.content)
                yield ChatGenerationChunk(message=AIMessageChunk(content="done"))
                return
            if legacy and last.content == prompt:
                name, args = "task", {"subagent_type": "general-purpose", "description": "review"}
            else:
                name, args = "ask_user", {"question": question}
            yield ChatGenerationChunk(message=AIMessageChunk(
                content="", tool_calls=[{"id": name, "name": name, "args": args}],
            ))

    model = NestedQuestion(messages=iter([]))
    monkeypatch.setattr(runner_mod.agent_policy, "model_for", lambda role: "model")
    monkeypatch.setattr(runner_mod.ModelFactory, "create_model", staticmethod(lambda model_id: model))
    runner = _build_adapter()._runner
    runner._checkpointer = InMemorySaver()
    scope = {"kind": "verify"}
    if not legacy:
        scope["direct_verify"] = True
    command = AgentCommand(
        run_id=uuid4(), session_id=uuid4(), operation=AgentOperation.START,
        prompt=prompt, model_id="model", mcp_token="", approval=None, answer=None,
        session_kind=SessionKind.TASK, tool_policy={"task_scope": scope},
    )

    async def execute(turn):
        return [event async for event in runner.execute(
            command=turn, tools=[],
            configurable={"thread_id": str(turn.session_id), "run_id": str(turn.run_id)},
        )]

    paused = await execute(command)
    assert ("task" in bound[0]) == legacy
    bound.clear()
    assert paused[-1]["type"] == "awaiting_user_answer"
    assert paused[-1]["question"] == question
    resumed = await execute(replace(command, operation=AgentOperation.ANSWER, prompt=None, answer=answer))
    assert resumed[-1]["type"] == "run_completed"
    assert len(received) == 1 and answer in received[0]
    assert ("task" in bound[-1]) == legacy


async def test_verify_followup_can_continue_the_checkpoint_after_step_limit(monkeypatch, guides):
    from langgraph.checkpoint.memory import InMemorySaver

    received = []
    generate = GenericFakeChatModel._generate

    def capture(self, messages, *args, **kwargs):
        received.append([message.content for message in messages if message.type == "human"])
        return generate(self, messages, *args, **kwargs)

    monkeypatch.setattr(GenericFakeChatModel, "_generate", capture)
    model = GenericFakeChatModel(messages=iter(["part", "done"]))
    monkeypatch.setattr(GenericFakeChatModel, "bind_tools", lambda self, tools, **kwargs: self)
    monkeypatch.setattr(runner_mod.agent_policy, "model_for", lambda role: "model")
    monkeypatch.setattr(runner_mod.ModelFactory, "create_model", staticmethod(lambda model_id: model))
    runner = _build_adapter(skills_paths=[], memory_paths=[])._runner
    runner._checkpointer = InMemorySaver()
    session_id = uuid4()

    async def turn(prompt):
        command = AgentCommand(
            run_id=uuid4(), session_id=session_id, operation=AgentOperation.START,
            prompt=prompt, model_id="model", mcp_token="", approval=None, answer=None,
            session_kind=SessionKind.TASK,
            tool_policy={"task_scope": {"kind": "verify", "direct_verify": True}},
        )
        return [event async for event in runner.execute(
            command=command, tools=[],
            configurable={"thread_id": str(session_id), "run_id": str(command.run_id)},
        )]

    original, followup = str(uuid4()), str(uuid4())
    with monkeypatch.context() as limit:
        limit.setattr(runner_mod, "_AGENT_RECURSION_LIMIT", 1)
        interrupted = await turn(original)
    assert interrupted[-1]["error_code"] == "AGENT_STEP_LIMIT"
    continued = await turn(followup)
    assert continued[-1]["type"] == "run_completed"
    assert received[-1] == [original, followup]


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

    assert set(run.tools) == set(_CHAT_TOOLS)
    assert run.prompt == runner_mod._DEFAULT_SYSTEM_PROMPT
    assert run.compaction == {compaction}


@pytest.mark.parametrize("operation", [AgentOperation.START, AgentOperation.APPROVE, AgentOperation.ANSWER])
@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK])
async def test_agent_session_adds_the_workspace_tool_guide_and_earlier_compaction(monkeypatch, operation, kind, guides):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 1_000_000})

    run = await recorder.execute(operation, session_kind=kind)

    assert set(run.tools) == {*_CHAT_TOOLS, "show_in_workspace"}
    assert runner_mod._DEFAULT_SYSTEM_PROMPT in run.prompt
    assert guides.workspace in run.prompt
    assert guides.orchestrator not in run.prompt
    assert run.subagent_prompts
    assert all(guides.workspace not in text for text in run.subagent_prompts)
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
        assert set(chat.tools) == set(_CHAT_TOOLS)
        assert chat.prompt == runner_mod._DEFAULT_SYSTEM_PROMPT


async def test_failed_agent_build_leaves_the_next_chat_run_unchanged(monkeypatch):
    recorder = _RunRecorder(monkeypatch, profile={"max_input_tokens": 1_000_000})
    with monkeypatch.context() as patch:
        failure = RuntimeError()
        patch.setattr(runner_mod, "create_deep_agent", MagicMock(side_effect=failure))
        with pytest.raises(RuntimeError) as raised:
            await recorder.execute(session_kind=SessionKind.AGENT)
        assert raised.value is failure

    assert (await recorder.execute()).compaction == {_CHAT_COMPACTION}


@pytest.mark.parametrize("content", [None, "  \n"])
async def test_agent_session_needs_its_workspace_guide(monkeypatch, tmp_path, content):
    guide = tmp_path / "WORKSPACE.md"
    if content is not None:
        guide.write_text(content, encoding="utf-8")
    monkeypatch.setattr(runner_mod, "_WORKSPACE_GUIDE_PATH", guide)
    recorder = _RunRecorder(monkeypatch, profile=None)

    with pytest.raises(RuntimeError):
        await recorder.execute(session_kind=SessionKind.AGENT)
    assert set((await recorder.execute()).tools) == set(_CHAT_TOOLS)
