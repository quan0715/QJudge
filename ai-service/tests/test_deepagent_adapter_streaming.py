from __future__ import annotations

import asyncio
import sys
import types
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx2
import pytest
from langgraph.errors import GraphRecursionError
from langgraph.types import Command
from openai import APIStatusError

_deepseek_stub = types.ModuleType("langchain_deepseek")
_openai_stub = types.ModuleType("langchain_openai")
_deepseek_stub.ChatDeepSeek = type("ChatDeepSeek", (), {})
_openai_stub.ChatOpenAI = type("ChatOpenAI", (), {})
sys.modules.setdefault("langchain_deepseek", _deepseek_stub)
sys.modules.setdefault("langchain_openai", _openai_stub)

from domain.models import SessionKind
from infrastructure.agent.deepagent_adapter import AgentCommand, AgentOperation
from infrastructure.agent.deepagent_adapter import DeepAgentAdapter


class _UsageOutput:
    def __init__(self, usage_metadata: dict[str, int]) -> None:
        self.usage_metadata = usage_metadata


class _Checkpointer:
    async def adelete_thread(self, _thread_id: str) -> None:
        return None


class _FakeAgent:
    def __init__(self, events: list[dict], state: SimpleNamespace, *, fail_with: Exception | None = None) -> None:
        self._events = events
        self._state = state
        self._fail_with = fail_with

    async def astream_events(self, _agent_input, *, config, version):
        assert config is not None
        assert version == "v2"
        if self._fail_with is not None:
            raise self._fail_with
        for event in self._events:
            yield event

    async def aget_state(self, _config):
        return self._state


class _FakeRecursionHandler:
    @staticmethod
    def is_graph_recursion_error(exc: BaseException) -> bool:
        return isinstance(exc, GraphRecursionError)

    @staticmethod
    def fallback_recursion_summary() -> str:
        return "fallback"

    async def summarize_interruption(self, *, agent, config, summary_model, usage) -> str:
        assert agent is not None
        assert config is not None
        return "recursion summary"


async def _collect_events(runner: DeepAgentAdapter, agent: _FakeAgent, *, workspace=False):
    events = []
    async for item in runner._runner._stream_events(
        agent=agent,
        agent_input={"messages": []},
        config={"configurable": {"thread_id": "thread-1"}, "metadata": {"workspace_agent": workspace}},
        run_id="run-1",
        thread_id="thread-1",
        model_id="deepseek-flash",
        event_queue=None,
    ):
        events.append(item)
    return events


def _build_runner() -> DeepAgentAdapter:
    runner = DeepAgentAdapter(
        mcp_provider=object(),
        artifact_service=object(),
        checkpoint_store=object(),
    )
    runner._runner._checkpointer = _Checkpointer()
    return runner


def _event_types(events: list[dict]) -> list[str]:
    return [event["type"] for event in events]


@pytest.mark.parametrize(
    ("workspace", "fail", "totals"),
    [
        (True, True, [(2, 3), (7, 10)]),
        (True, False, [(2, 3), (7, 10)]),
        (False, True, []),
        (False, False, [(7, 10)]),
    ],
)
def test_workspace_checkpoints_completed_calls_before_later_failures(workspace, fail, totals):
    class MultiCallAgent(_FakeAgent):
        async def astream_events(self, *args, **kwargs):
            for n, m in [(2, 3), (0, 0), (5, 7)]:
                yield {
                    "event": "on_chat_model_end",
                    "data": {"output": _UsageOutput({"input_tokens": n, "output_tokens": m})},
                }
            if fail:
                raise RuntimeError("later model failed")

    agent = MultiCallAgent([], SimpleNamespace(interrupts=()))
    events = asyncio.run(_collect_events(_build_runner(), agent, workspace=workspace))
    assert events[-1]["type"] == ("run_failed" if fail else "run_completed")
    assert [
        (event["input_tokens"], event["output_tokens"])
        for event in events if event["type"] == "usage_report"
    ] == totals


def test_stream_events_orders_usage_before_run_completed_on_normal_path():
    runner = _build_runner()
    agent = _FakeAgent(
        events=[
            {
                "event": "on_chat_model_end",
                "data": {"output": _UsageOutput({"input_tokens": 2, "output_tokens": 3})},
            }
        ],
        state=SimpleNamespace(interrupts=()),
    )

    events = asyncio.run(_collect_events(runner, agent))
    types = _event_types(events)

    assert types.count("usage_report") == 1
    assert types.count("run_completed") == 1
    assert types.index("usage_report") < types.index("run_completed")


def test_stream_events_orders_usage_before_awaiting_approval_on_interrupt_path():
    runner = _build_runner()
    interrupt = SimpleNamespace(
        value={
            "action_requests": [{"name": "qjudge_exam", "args": {"action": "create"}}],
            "review_configs": [{"action_name": "qjudge_exam", "allowed_decisions": ["approve", "reject"]}],
        }
    )
    agent = _FakeAgent(
        events=[
            {
                "event": "on_chat_model_end",
                "data": {"output": _UsageOutput({"input_tokens": 5, "output_tokens": 7})},
            }
        ],
        state=SimpleNamespace(interrupts=(interrupt,)),
    )

    events = asyncio.run(_collect_events(runner, agent))
    types = _event_types(events)

    assert types.count("usage_report") == 1
    assert types.count("awaiting_approval") == 1
    assert types.index("usage_report") < types.index("awaiting_approval")


def test_stream_events_fail_closed_when_interrupt_payload_has_no_actions():
    runner = _build_runner()
    interrupt = SimpleNamespace(value={"action_requests": [], "review_configs": []})
    agent = _FakeAgent(
        events=[
            {
                "event": "on_chat_model_end",
                "data": {"output": _UsageOutput({"input_tokens": 1, "output_tokens": 1})},
            }
        ],
        state=SimpleNamespace(interrupts=(interrupt,)),
    )

    events = asyncio.run(_collect_events(runner, agent))
    types = _event_types(events)

    assert types.count("usage_report") == 1
    assert "awaiting_approval" not in types
    assert types[-1] == "run_failed"
    assert events[-1]["error_code"] == "INTERRUPT_PAYLOAD_INVALID"


@pytest.mark.parametrize(("status", "body", "expected"), [
    (429, {"code": "insufficient_quota"}, "MODEL_QUOTA_EXHAUSTED"),
    (429, {"error": {"type": "insufficient_quota"}}, "MODEL_QUOTA_EXHAUSTED"),
    (429, {"error": {"code": "insufficient_balance"}}, "MODEL_QUOTA_EXHAUSTED"),
    (402, {"code": "invalid_request_error"}, "MODEL_QUOTA_EXHAUSTED"),
    (429, {"code": "rate_limit_exceeded", "message": "insufficient_quota"}, "AGENT_ERROR"),
    (400, {"metadata": {"code": "insufficient_quota"}}, "AGENT_ERROR"),
    (400, "insufficient balance", "AGENT_ERROR"),
])
def test_provider_quota_uses_status_or_structured_error_codes(status, body, expected):
    response = httpx2.Response(status, request=httpx2.Request("POST", "https://model.test/v1/responses"))
    failure = APIStatusError("upstream request failed", response=response, body=body)
    agent = _FakeAgent([], SimpleNamespace(interrupts=()), fail_with=failure)

    events = asyncio.run(_collect_events(_build_runner(), agent))

    assert events[-1]["type"] == "run_failed"
    assert events[-1]["error_code"] == expected
    assert events[-1]["message"]


@pytest.mark.parametrize("message", ["insufficient_quota", "insufficient balance"])
def test_non_provider_exception_text_cannot_report_a_quota_failure(message):
    agent = _FakeAgent([], SimpleNamespace(interrupts=()), fail_with=RuntimeError(message))
    events = asyncio.run(_collect_events(_build_runner(), agent))
    assert events[-1]["type"] == "run_failed"
    assert events[-1]["error_code"] == "AGENT_ERROR"


def test_stream_events_recursion_path_emits_summary_then_usage_then_completed():
    runner = _build_runner()
    runner._runner._recursion_handler = _FakeRecursionHandler()
    agent = _FakeAgent(
        events=[],
        state=SimpleNamespace(interrupts=(), values={"messages": []}),
        fail_with=GraphRecursionError("boom"),
    )

    events = asyncio.run(_collect_events(runner, agent))
    types = _event_types(events)

    assert "agent_message_delta" in types
    assert types.count("usage_report") == 1
    assert types.count("run_completed") == 1
    assert types.index("agent_message_delta") < types.index("usage_report")
    assert types.index("usage_report") < types.index("run_completed")


@pytest.mark.parametrize("kind", [SessionKind.AGENT, SessionKind.TASK])
@pytest.mark.parametrize("writer", ["same", "separate", "offline", "slow"])
async def test_workspace_step_limit_preserves_incomplete_status_and_selected_model(monkeypatch, kind, writer):
    from infrastructure.agent import deepagent_adapter as module

    runner = _build_runner()._runner
    primary = str(uuid4())
    selected = primary if writer == "same" else str(uuid4())
    marker = str(uuid4())
    models = []
    invoked = []

    class Writer:
        def __init__(self, name):
            self.name = name

        async def ainvoke(self, prompt):
            invoked.append(self.name)
            if writer == "offline":
                raise RuntimeError("summary provider offline")
            if writer == "slow":
                await asyncio.Event().wait()
            return SimpleNamespace(
                content=[{"type": "reasoning", "text": "private"}, {"type": "text", "text": marker}],
                usage_metadata={"input_tokens": 3, "output_tokens": 7},
            )

    class Interrupted(_FakeAgent):
        async def astream_events(self, *args, **kwargs):
            yield {"event": "on_chat_model_end", "data": {
                "output": _UsageOutput({"input_tokens": 2, "output_tokens": 5}),
            }}
            raise GraphRecursionError()

    def create(model_id=None):
        models.append(model_id)
        return Writer(model_id)

    command = AgentCommand(
        run_id=uuid4(), session_id=uuid4(), operation=AgentOperation.START,
        prompt="review", model_id=primary, mcp_token="", approval=None, answer=None,
        session_kind=kind,
    )
    agent = Interrupted([], SimpleNamespace(values={"messages": [SimpleNamespace(content=command.prompt)]}))
    monkeypatch.setattr(module.agent_policy, "model_for", {"summarize": selected}.__getitem__)
    monkeypatch.setattr(module.ModelFactory, "create_model", staticmethod(create))
    monkeypatch.setattr(runner, "_build_agent", lambda **kwargs: agent)
    if writer == "slow":
        monkeypatch.setattr(module, "_INTERRUPTION_SUMMARY_TIMEOUT_SECONDS", 0.01)
    events = [event async for event in runner.execute(
        command=command, tools=[],
        configurable={"thread_id": str(command.session_id), "run_id": str(command.run_id)},
    )]
    assert models == list(dict.fromkeys([primary, selected]))
    assert invoked == [selected]
    assert events[-1]["type"] == "run_failed"
    assert events[-1]["error_code"] == "AGENT_STEP_LIMIT"
    assert "run_completed" not in _event_types(events)
    [summary] = [event["content"] for event in events if event["type"] == "agent_message_delta"]
    usage = [(e["input_tokens"], e["output_tokens"]) for e in events if e["type"] == "usage_report"]
    if writer in ("offline", "slow"):
        assert summary == runner._recursion_handler.fallback_recursion_summary()
        assert usage == [(2, 5)]
    else:
        assert summary == marker
        assert usage == [(2, 5), (5, 12)]


def test_runner_execute_uses_caller_configurable_ids(monkeypatch):
    runner = _build_runner()
    captured: dict = {}
    command = AgentCommand(
        run_id=UUID("11111111-1111-4111-8111-111111111111"),
        session_id=UUID("22222222-2222-4222-8222-222222222222"),
        operation=AgentOperation.START,
        prompt="hello",
        model_id="deepseek-flash",
        mcp_token="mcp-token",
        approval=None,
        answer=None,
    )

    async def fake_stream_events(
        agent, agent_input, config, run_id, thread_id, model_id, event_queue=None, summary_model=None, command=None
    ):
        captured.update(
            agent_input=agent_input,
            config=config,
            run_id=run_id,
            thread_id=thread_id,
            model_id=model_id,
        )
        yield {"type": "run_completed", "run_id": run_id}

    def create_model_off_loop(model_id=None):
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return f"model:{model_id}"
        raise AssertionError("model built on the event loop")

    built: dict = {}
    monkeypatch.setattr(
        "infrastructure.agent.deepagent_adapter.ModelFactory.create_model",
        staticmethod(create_model_off_loop),
    )
    monkeypatch.setattr(
        runner._runner, "_build_agent", lambda **kwargs: built.update(kwargs) or object()
    )
    monkeypatch.setattr(runner._runner, "_stream_events", fake_stream_events)

    async def collect():
        return [
            event
            async for event in runner._runner.execute(
                command=command,
                tools=[],
                configurable={
                    "thread_id": str(command.session_id),
                    "run_id": str(command.run_id),
                },
            )
        ]

    events = asyncio.run(collect())

    assert events == [{"type": "run_completed", "run_id": str(command.run_id)}]
    assert built["model"] == "model:deepseek-flash"
    assert captured == {
        "agent_input": {"messages": [{
            "role": "user", "id": str(command.run_id), "content": command.prompt,
        }]},
        "config": {
            "configurable": {
                "thread_id": str(command.session_id),
                "run_id": str(command.run_id),
            },
            "metadata": {
                "thread_id": str(command.session_id),
                "run_id": str(command.run_id),
            },
            "recursion_limit": 100,
        },
        "run_id": str(command.run_id),
        "thread_id": str(command.session_id),
        "model_id": "deepseek-flash",
    }


@pytest.mark.parametrize(
    ("operation", "approval", "answer", "expected_resume"),
    [
        (
            AgentOperation.RESUME,
            {"decisions": [{"type": "approve"}]},
            None,
            {"decisions": [{"type": "approve"}]},
        ),
        (
            AgentOperation.APPROVE,
            {"decision": "reject"},
            None,
            {"decisions": [{"type": "reject"}]},
        ),
        (AgentOperation.ANSWER, None, "because", {"answer": "because"}),
    ],
)
def test_runner_resume_operations_keep_caller_ids(
    monkeypatch, operation, approval, answer, expected_resume
):
    runner = _build_runner()
    captured: dict = {}
    command = AgentCommand(
        run_id=UUID("11111111-1111-4111-8111-111111111111"),
        session_id=UUID("22222222-2222-4222-8222-222222222222"),
        operation=operation,
        prompt=None,
        model_id="deepseek-flash",
        mcp_token="mcp-token",
        approval=approval,
        answer=answer,
    )

    async def fake_stream_events(
        agent, agent_input, config, run_id, thread_id, model_id, event_queue=None, summary_model=None, command=None
    ):
        captured.update(
            agent_input=agent_input,
            config=config,
            run_id=run_id,
            thread_id=thread_id,
        )
        yield {"type": "run_completed", "run_id": run_id}

    monkeypatch.setattr(
        "infrastructure.agent.deepagent_adapter.ModelFactory.create_model",
        staticmethod(lambda model_id=None: object()),
    )
    monkeypatch.setattr(runner._runner, "_build_agent", lambda **_kwargs: object())
    monkeypatch.setattr(runner._runner, "_stream_events", fake_stream_events)

    async def collect():
        return [
            event
            async for event in runner._runner.execute(
                command=command,
                tools=[],
                configurable={
                    "thread_id": str(command.session_id),
                    "run_id": str(command.run_id),
                },
            )
        ]

    asyncio.run(collect())

    assert isinstance(captured["agent_input"], Command)
    assert captured["agent_input"].resume == expected_resume
    assert captured["run_id"] == str(command.run_id)
    assert captured["thread_id"] == str(command.session_id)
    assert captured["config"]["configurable"] == {
        "thread_id": str(command.session_id),
        "run_id": str(command.run_id),
    }


def test_stream_events_tags_subagent_tool_events_with_parent_task():
    runner = _build_runner()
    agent = _FakeAgent(
        events=[
            {"event": "on_tool_start", "name": "task", "run_id": "T1",
             "parent_ids": ["root"], "data": {"input": {"description": "批改 Q3"}}},
            {"event": "on_tool_start", "name": "echo_tool", "run_id": "C1",
             "parent_ids": ["root", "T1"], "data": {"input": {}}},
        ],
        state=SimpleNamespace(interrupts=()),
    )

    events = asyncio.run(_collect_events(runner, agent))
    starts = [e for e in events if e["type"] == "tool_call_started"]

    assert "parent_tool_call_id" not in starts[0]
    assert starts[1]["parent_tool_call_id"] == "T1"
