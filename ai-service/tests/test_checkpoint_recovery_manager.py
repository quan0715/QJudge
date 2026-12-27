from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx2
import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph
from openai import BadRequestError

from infrastructure.agent.checkpoint_recovery_manager import CheckpointRecoveryManager


def invalid_request(code=None, param=None):
    response = httpx2.Response(400, request=httpx2.Request("POST", "https://model.test"))
    return BadRequestError(str(uuid4()), response=response, body={"code": code, "param": param})


def call(call_id):
    return {"id": call_id, "name": "qjudge_exam", "args": {"action": "get"}}


@pytest.fixture
def config():
    return {"configurable": {"thread_id": str(uuid4())}}


async def collect(agent, config, stream, store=None):
    manager = CheckpointRecoveryManager(checkpointer=store or object())
    return [event async for event in manager.stream_with_recovery(
        agent=agent, config=config, thread_id=config["configurable"]["thread_id"], run_stream=stream,
    )]


def failing_stream(error):
    async def stream():
        raise error
        yield  # pragma: no cover
    return stream


@pytest.mark.asyncio
@pytest.mark.parametrize("second_failure", [False, True])
async def test_only_missing_result_is_repaired_before_a_later_turn(config, second_failure):
    # Use the actual message reducer and versioned checkpoint store.
    store = InMemorySaver()
    graph = StateGraph(MessagesState)
    graph.add_node("reply", lambda state: {})
    graph.add_edge(START, "reply")
    graph.add_edge("reply", END)
    agent = graph.compile(checkpointer=store)
    first, second = str(uuid4()), str(uuid4())
    question = AIMessage(content="", tool_calls=[call(first), call(second)])
    answer = ToolMessage(tool_call_id=first, content=str(uuid4()))
    follow_up = HumanMessage(content=str(uuid4()))
    await agent.ainvoke({"messages": [question, answer, follow_up]}, config)
    before = await agent.aget_state(config)
    attempts = []
    error = invalid_request(param="messages[1]")
    retry_error = invalid_request()

    async def stream():
        attempts.append(await agent.aget_state(config))
        if len(attempts) == 1:
            raise ExceptionGroup("wrapped", [error])
        if second_failure:
            raise retry_error
        yield {"type": "ok"}

    if second_failure:
        with pytest.raises(BadRequestError) as failure:
            await collect(agent, config, stream, store)
        assert failure.value is retry_error
    else:
        assert await collect(agent, config, stream, store) == [{"type": "ok"}]
    assert len(attempts) == 2
    messages = (await agent.aget_state(config)).values["messages"]
    assert [m for m in messages if m in (question, answer, follow_up)] == [question, answer, follow_up]
    assert messages[-1] == follow_up
    results = {m.tool_call_id: m for m in messages if isinstance(m, ToolMessage)}
    assert results[first] == answer
    assert results[second].status == "error"
    assert len(messages) == 4
    assert (await agent.aget_state(before.config)).values == before.values


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [
    RuntimeError("insufficient tool messages following tool_calls"),
    invalid_request(code="context_length_exceeded"), invalid_request(param="temperature"),
    ExceptionGroup("mixed", [invalid_request(), RuntimeError("unrelated")]),
])
async def test_unrelated_failures_never_touch_history(config, error):
    agent = AsyncMock()
    with pytest.raises(type(error)) as raised:
        await collect(agent, config, failing_stream(error))
    assert raised.value is error
    agent.aget_state.assert_not_awaited()
    agent.aupdate_state.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("condition", ["complete", "paused", "nested_pause", "ambiguous", "write_failed"])
async def test_preserves_original_failure_and_checkpoint_when_repair_is_unsafe(config, condition):
    store = AsyncMock()
    agent = AsyncMock()
    identifier = str(uuid4())
    messages = [AIMessage(content="", tool_calls=[call(identifier)])]
    if condition == "complete":
        messages.append(ToolMessage(tool_call_id=identifier, content=str(uuid4())))
    if condition == "ambiguous":
        messages.append(AIMessage(content="", tool_calls=[call(identifier)]))
    agent.aget_state.return_value = SimpleNamespace(
        values={"messages": messages}, interrupts=(object(),) if condition == "paused" else (),
        tasks=(SimpleNamespace(interrupts=(object(),)),) if condition == "nested_pause" else (),
    )
    agent.aupdate_state.side_effect = OSError()
    error = invalid_request()
    with pytest.raises(BadRequestError) as failure:
        await collect(agent, config, failing_stream(error), store)
    assert failure.value is error
    assert agent.aupdate_state.await_count == int(condition == "write_failed")
    store.adelete_thread.assert_not_awaited()


@pytest.mark.asyncio
async def test_does_not_replay_after_emitting_a_tool_event(config):
    agent = AsyncMock()

    async def stream():
        yield {"type": "tool_call_started", "tool_call_id": str(uuid4())}
        raise invalid_request()

    with pytest.raises(BadRequestError):
        await collect(agent, config, stream)
    agent.aget_state.assert_not_awaited()


@pytest.mark.asyncio
async def test_cancelled_review_stays_paused(config):
    agent = AsyncMock()
    agent.aget_state.return_value = SimpleNamespace(interrupts=(object(),))
    with pytest.raises(asyncio.CancelledError):
        await collect(agent, config, failing_stream(asyncio.CancelledError()))
    agent.aupdate_state.assert_not_awaited()


def test_recovery_manager_requires_initialized_checkpointer():
    with pytest.raises(RuntimeError):
        CheckpointRecoveryManager(checkpointer=None)
