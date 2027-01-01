"""Exercise the actual checkpoint, pause projection and worker resume path."""

from dataclasses import replace
from uuid import uuid4

import pytest
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessageChunk, ToolMessage
from langchain_core.outputs import ChatGenerationChunk
from langgraph.checkpoint.memory import InMemorySaver

from application.event_reducer import reduce_run_event
from domain.models import Principal, Run, RunKind, RunStatus, SessionKind
from infrastructure.agent import deepagent_adapter as adapter
from worker.runtime import ClaimMode, RunClaim, WorkerRuntime


@pytest.mark.parametrize("layout", ["direct", "nested", "parallel_subagents"])
@pytest.mark.parametrize("legacy", [False, True], ids=["current", "pending_before_upgrade"])
async def test_parallel_questions_resume_individually(monkeypatch, layout, legacy):
    prompt = str(uuid4())
    replies = {str(uuid4()): str(uuid4()) for _ in range(2)}
    delivered = []

    class AskQuestions(GenericFakeChatModel):
        def bind_tools(self, tools, **kwargs):
            return self

        async def _astream(self, messages, **kwargs):
            last = messages[-1]
            if isinstance(last, ToolMessage):
                delivered.extend(
                    (m.tool_call_id, m.content) for m in messages
                    if isinstance(m, ToolMessage) and m.name == "ask_user"
                )
                yield ChatGenerationChunk(message=AIMessageChunk(content="done"))
                return
            if layout != "direct" and last.content == prompt:
                parts = list(replies) if layout == "parallel_subagents" else [str(uuid4())]
                calls = [
                    {"name": "task", "id": str(uuid4()),
                     "args": {"subagent_type": "general-purpose", "description": part}}
                    for part in parts
                ]
            else:
                questions = [last.content] if layout == "parallel_subagents" else replies
                calls = [
                    {"name": "ask_user", "id": q, "args": {"question": q}}
                    for q in questions
                ]
            yield ChatGenerationChunk(message=AIMessageChunk(content="", tool_calls=calls))

    model = AskQuestions(messages=iter([]))
    monkeypatch.setattr(adapter.agent_policy, "model_for", lambda role: "test")
    monkeypatch.setattr(adapter.ModelFactory, "create_model", staticmethod(lambda model_id: model))
    runner = adapter.DeepAgentAdapter(
        mcp_provider=object(), artifact_service=object(), checkpoint_store=object(),
        skills_paths=[], memory_paths=[],
    )._runner
    runner._checkpointer = InMemorySaver()
    run = Run(uuid4(), uuid4(), RunStatus.RUNNING, RunKind.CHAT, "test")
    config = {"thread_id": str(run.session_id), "run_id": str(run.id)}
    scope = {"kind": "verify", "direct_verify": layout == "direct"}
    seen = set()
    for epoch in range(len(replies) + 1):
        claim = RunClaim(
            ClaimMode.EXECUTE, run, Principal("test", "teacher"), prompt, epoch,
            tool_policy={"task_scope": scope}, session_kind=SessionKind.TASK,
        )
        command = WorkerRuntime._command_for(claim, "test")
        events = [event async for event in runner.execute(command=command, tools=[], configurable=config)]
        last = events[-1]
        if epoch == len(replies):
            assert last["type"] == "run_completed"
            break
        assert last["type"] == "awaiting_user_answer"
        if legacy and not epoch:
            last.pop("interrupt_id", None)
        run = reduce_run_event(run, None, last).run
        question = run.pause_payload["question"]
        assert question not in seen
        seen.add(question)
        run = replace(
            run, kind=RunKind.RESUME,
            status=RunStatus.RUNNING,
            pause_payload={**run.pause_payload, "command": {"type": "answer", "answer": replies[question]}},
        )
    assert seen == set(replies)
    assert len(delivered) == len(replies)
    assert {call_id for call_id, _ in delivered} == seen
    for call_id, content in delivered:
        assert replies[call_id] in content


async def test_failed_retry_restores_pending_review_without_approving_parallel_actions(monkeypatch):
    from typing import TypedDict

    from langgraph.graph import END, START, StateGraph
    from langgraph.types import interrupt

    class State(TypedDict):
        messages: list

    results = {}
    review = {"action_requests": [{"name": "qjudge_exam", "args": {"action": "create"}}]}
    question = {"type": "ask_user", "question": str(uuid4())}

    def node(name, payload):
        def wait_for_teacher(state):
            results[name] = interrupt(payload)
            return {}
        return wait_for_teacher

    graph = StateGraph(State)
    for name, payload in (("a", review), ("b", review), ("c", question)):
        graph.add_node(name, node(name, payload))
        graph.add_edge(START, name)
        graph.add_edge(name, END)
    compiled = graph.compile(checkpointer=InMemorySaver())
    runner = adapter.DeepAgentAdapter(
        mcp_provider=object(), artifact_service=object(), checkpoint_store=object(),
    )._runner
    runner._checkpointer = compiled.checkpointer
    monkeypatch.setattr(runner, "_build_agent", lambda **kwargs: compiled)
    monkeypatch.setattr(adapter.agent_policy, "model_for", lambda role: "test")
    monkeypatch.setattr(adapter.ModelFactory, "create_model", staticmethod(lambda model_id: object()))

    session_id = uuid4()
    run = Run(uuid4(), session_id, RunStatus.RUNNING, RunKind.CHAT, "test")

    async def execute(current, *, retry=False):
        claim = RunClaim(
            ClaimMode.EXECUTE, current, Principal("test", "teacher"), str(uuid4()),
            session_kind=SessionKind.TASK, retry_failed_task=retry,
        )
        events = [event async for event in runner.execute(
            command=WorkerRuntime._command_for(claim, "test"), tools=[],
            configurable={"thread_id": str(session_id), "run_id": str(current.id)},
        )]
        return events[-1]

    def resume(paused, decision):
        pause = reduce_run_event(run, None, paused).run.pause_payload
        return replace(run, kind=RunKind.RESUME, pause_payload={**pause, "command": decision})

    first = await execute(run)
    run = replace(run, id=uuid4())
    restored = await execute(run, retry=True)
    assert restored["interrupt_id"] == first["interrupt_id"]
    assert results == {}
    approval = {"type": "approval", "decision": "approve"}
    # A stale verdict or ambiguous pre-upgrade decision must never reach a sibling.
    for stale_id in (None, uuid4().hex):
        repeated = await execute(resume({**restored, "interrupt_id": stale_id}, approval))
        assert repeated["interrupt_id"] == restored["interrupt_id"]
        assert results == {}

    decisions = iter([approval, {"type": "approval", "decision": "reject"}])
    presented = restored
    seen = set()
    answer = str(uuid4())
    while presented["type"] != "run_completed":
        assert presented["interrupt_id"] not in seen
        seen.add(presented["interrupt_id"])
        if presented["type"] == "awaiting_user_answer":
            reply = {"type": "answer", "answer": answer}
        else:
            assert presented["type"] == "awaiting_approval"
            reply = next(decisions)
        presented = await execute(resume(presented, reply))
        assert len(results) == len(seen)
    assert results["c"] == {"answer": answer}
    assert {results[key]["decisions"][0]["type"] for key in ("a", "b")} == {"approve", "reject"}
