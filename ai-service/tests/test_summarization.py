"""Compaction keeps complete tool-call groups with the pinned agent stack."""

import asyncio
import re
from typing import Any
from unittest.mock import MagicMock

import pytest
from deepagents.backends.filesystem import FilesystemBackend
from langchain.agents.middleware.types import ModelRequest, ModelResponse
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from domain.models import SessionKind
from infrastructure.agent import deepagent_adapter as module


class _RecordingModel(GenericFakeChatModel):
    seen: list[Any] = []

    def bind_tools(self, tools: Any, **kwargs: Any) -> "_RecordingModel":
        return self

    def _generate(self, messages: Any, *args: Any, **kwargs: Any) -> Any:
        self.seen.append([m for m in messages if not isinstance(m, SystemMessage)])
        return super()._generate(messages, *args, **kwargs)


@pytest.mark.parametrize("limit,expected", [(None, 80_000), (64_000, 44_800), (1_000_000, 80_000)])
def test_agent_trigger_tokens(limit, expected):
    assert module.agent_trigger_tokens(limit) == expected


def _dialogue(label: str, turns: int) -> list[Any]:
    """Teacher and agent messages of about 3,000 tokens a turn, marked by turn."""
    return [
        message for turn in range(turns)
        for message in (
            HumanMessage(f"[{label}-{turn}]" + "x" * 6_000), AIMessage("y" * 6_000)
        )
    ]


def _tool_run(label: str, results: int) -> list[Any]:
    """One teacher message answered by tool results of about 3,000 tokens each."""
    return [HumanMessage(f"[{label}-request]"), *(
        message for index in range(results)
        for message in (
            AIMessage("", tool_calls=[{"name": "read", "args": {}, "id": f"{label}-{index}"}]),
            ToolMessage(f"[{label}-{index}]" + "z" * 12_000, tool_call_id=f"{label}-{index}"),
        )
    )]


def _markers(text: Any) -> list[str]:
    return re.findall(r"\[(\w+-\w+)\]", str(text))


def _summary_inputs(seen: list[Any]) -> list[str]:
    return [m[0].content for m in seen if "Messages to summarize:" in str(m[0].content)]


async def _converse(
    kind: SessionKind, turns: list[list[Any]], replies: list[str], *, limit: int | None = 1_000_000,
):
    """Send each turn to one conversation; return model requests and notices."""
    model = _RecordingModel(
        disable_streaming=True, messages=iter(map(AIMessage, replies)),
        profile={"max_input_tokens": limit} if limit else None, seen=[],
    )
    adapter = module.DeepAgentAdapter(
        mcp_provider=MagicMock(), artifact_service=MagicMock(), checkpoint_store=MagicMock(),
        skills_paths=[], memory_paths=[],
    )
    adapter._runner._checkpointer = InMemorySaver()
    events: asyncio.Queue = asyncio.Queue()
    agent = adapter._runner._build_agent(
        model=model, system_prompt=None, tools=[], event_queue=events, session_kind=kind,
    )
    config = {"configurable": {"thread_id": "teacher"}}
    emitted = []
    for messages in turns:
        await agent.ainvoke({"messages": messages}, config)
        emitted.append([events.get_nowait()["type"] for _ in range(events.qsize())])
    return model.seen, emitted


_LONG_THEN_SHORT = [
    [*_dialogue("old", 30), HumanMessage("第一個新問題")], [HumanMessage("第二個新問題")],
]


async def test_workspace_summary_stays_out_of_streamed_answer():
    model = _RecordingModel(
        messages=iter(map(AIMessage, ["private summary", "public reply"])),
        profile={"max_input_tokens": 1_000_000}, seen=[],
    )
    adapter = module.DeepAgentAdapter(
        mcp_provider=MagicMock(), artifact_service=MagicMock(), checkpoint_store=MagicMock(),
        skills_paths=[], memory_paths=[],
    )
    adapter._runner._checkpointer = InMemorySaver()
    queue: asyncio.Queue = asyncio.Queue()
    agent = adapter._runner._build_agent(
        model=model, system_prompt=None, tools=[], event_queue=queue, session_kind=SessionKind.AGENT,
    )
    events = [event async for event in adapter._runner._stream_raw_events(
        agent=agent, agent_input={"messages": _LONG_THEN_SHORT[0]},
        config={"configurable": {"thread_id": "teacher"}, "metadata": {"workspace_agent": True}},
        event_queue=queue, usage_accumulator=module.UsageAccumulator(),
    )]
    assert any(event["type"] == "summarization_ended" for event in events)
    assert "".join(e["content"] for e in events if e["type"] == "agent_message_delta") == "public reply"


async def test_agent_conversation_is_compacted_once_on_a_large_model():
    seen, emitted = await _converse(
        SessionKind.AGENT, _LONG_THEN_SHORT, ["Summary", "回答一", "回答二"]
    )

    _summary_request, first, second = seen
    assert "Summary" in first[0].content
    assert 1 < len(first) < 20
    assert first[-1].content == "第一個新問題"
    assert [m.content for m in second[-2:]] == ["回答一", "第二個新問題"]
    assert len(second) == len(first) + 2
    # The second turn is short again, so the teacher must not see another notice.
    assert emitted == [["summarization_started", "summarization_ended"], []]


async def test_chat_conversation_of_the_same_length_is_not_compacted():
    seen, emitted = await _converse(SessionKind.CHAT, _LONG_THEN_SHORT, ["回答一", "回答二"])

    assert [len(messages) for messages in seen] == [61, 63]
    assert emitted == [[], []]


@pytest.mark.parametrize("limit", [1_000_000, None])
async def test_second_agent_summary_builds_on_the_first(limit):
    seen, _emitted = await _converse(
        SessionKind.AGENT,
        [
            [*_dialogue("old", 28), HumanMessage("第一個新問題")],
            [*_dialogue("new", 24), HumanMessage("第二個新問題")],
        ],
        ["FIRST-SUMMARY", "回答一", "SECOND-SUMMARY", "回答二"],
        limit=limit,
    )

    first, second = _summary_inputs(seen)
    assert "FIRST-SUMMARY" in second
    # Every turn is either summarized or still in the conversation.
    kept_after_first, kept_after_second = _markers(seen[1]), _markers(seen[3])
    assert _markers(first) + kept_after_first == [f"old-{turn}" for turn in range(28)]
    assert _markers(second) + kept_after_second == [
        *kept_after_first, *(f"new-{turn}" for turn in range(24)),
    ]


async def test_agent_summary_covers_a_run_of_large_tool_results():
    seen, _emitted = await _converse(
        SessionKind.AGENT, [_tool_run("exam", 30)], ["TOOL-SUMMARY", "完成"],
    )

    [summary_input] = _summary_inputs(seen)
    assert _markers(summary_input) + _markers(seen[1]) == [
        "exam-request", *(f"exam-{index}" for index in range(30)),
    ]
    assert "TOOL-SUMMARY" in seen[1][0].content


async def test_agent_summary_drops_the_oldest_messages_but_never_the_earlier_summary():
    """64,000 tokens allow a 44,800 token summary request; each turn removes far more."""
    seen, _emitted = await _converse(
        SessionKind.AGENT,
        [[*_dialogue("old", 30), HumanMessage("第一個新問題")], _tool_run("exam", 30)],
        ["FIRST-SUMMARY", "回答一", "SECOND-SUMMARY", "完成"],
        limit=64_000,
    )

    for summary_input in _summary_inputs(seen):
        assert 40_000 < len(summary_input) / 4 < 48_000
    second = _summary_inputs(seen)[1]
    assert "FIRST-SUMMARY" in second
    summarized = _markers(second)
    kept = _markers(seen[3])
    assert "exam-request" not in summarized
    # A gap-free tail: only the oldest results are missing.
    results = [f"exam-{index}" for index in range(30)]
    assert summarized
    assert summarized + kept == results[-len(summarized + kept):]


async def test_agent_summary_keeps_the_end_of_one_result_too_large_to_summarize():
    seen, _emitted = await _converse(
        SessionKind.AGENT,
        [[
            HumanMessage("[exam-request]"),
            AIMessage("", tool_calls=[{"name": "read", "args": {}, "id": "huge"}]),
            ToolMessage("z" * 240_000 + "[exam-end]", tool_call_id="huge"),
            AIMessage("y" * 20_000), HumanMessage("新問題"),
        ]],
        ["SUMMARY", "完成"],
        limit=64_000,
    )

    [summary_input] = _summary_inputs(seen)
    assert _markers(summary_input) == ["exam-end"]
    assert 40_000 < len(summary_input) / 4 < 48_000


def _agent_middleware(*, limit: int = 1_000_000, backend: Any = None, **kwargs: Any) -> Any:
    token = module._AGENT_TRIGGER_TOKENS.set(module.agent_trigger_tokens(limit))
    try:
        return module._SafeSummarizationMiddleware(
            model=GenericFakeChatModel(messages=iter([]), profile={"max_input_tokens": limit}),
            backend=backend or MagicMock(), **kwargs,
        )
    finally:
        module._AGENT_TRIGGER_TOKENS.reset(token)


def _large_reads() -> list[Any]:
    """One request for two results: a large one, and one that is kept with what follows."""
    return [
        AIMessage("", tool_calls=[
            {"name": "read", "args": {}, "id": call} for call in ("large", "small")
        ]),
        ToolMessage("z" * 400_000, tool_call_id="large"),
        ToolMessage("z" * 20_000, tool_call_id="small"),
    ]


async def test_agent_summary_is_not_rewritten_when_there_is_nothing_else_to_summarize():
    seen, emitted = await _converse(
        SessionKind.AGENT,
        [
            [*_dialogue("old", 30), HumanMessage("第一個新問題")],
            _large_reads(), [HumanMessage("第二個新問題")], [HumanMessage("第三個新問題")],
        ],
        # More replies than are due, for the summaries that must not be written.
        ["FIRST-SUMMARY", "回答一", "SECOND-SUMMARY", "回答二", "回答三", "回答四", "多", "多"],
    )

    assert len(_summary_inputs(seen)) == 2
    assert "SECOND-SUMMARY" in seen[-1][0].content
    assert [m.content for m in seen[-1][-3:]] == ["第二個新問題", "回答三", "第三個新問題"]
    notice = ["summarization_started", "summarization_ended"]
    assert emitted == [notice, notice, [], []]


async def test_agent_request_with_only_a_summary_to_compact_goes_out_with_a_shorter_tail(tmp_path):
    summary = HumanMessage("SUMMARY", additional_kwargs={"lc_source": "summarization"})
    history = [HumanMessage("Old question"), *_large_reads()]
    summarized, requests, events = [], [], asyncio.Queue()
    middleware = _agent_middleware(
        limit=64_000, backend=FilesystemBackend(root_dir=tmp_path, virtual_mode=True),
        summarizer=lambda messages: summarized.append(messages) or "NEW SUMMARY",
        event_queue=events,
    )

    async def handle(request):
        requests.append(request)
        return ModelResponse(result=[AIMessage("Complete")])

    await middleware.awrap_model_call(
        ModelRequest(model=middleware.model, messages=history, tools=[], state={
            "messages": history,
            "_summarization_event": {"cutoff_index": 1, "summary_message": summary, "file_path": None},
        }),
        handle,
    )

    assert summarized == []
    assert events.empty()
    [request] = requests
    assert request.messages[:2] == [summary, history[1]]
    assert [m.tool_call_id for m in request.messages[2:]] == ["large", "small"]
    assert len(request.messages[2].content) < 40_000


async def test_agent_summary_limit_follows_the_model_that_writes_the_summary():
    writer = _RecordingModel(
        disable_streaming=True, messages=iter([AIMessage("SUMMARY")]),
        profile={"max_input_tokens": 20_000}, seen=[],
    )

    await _agent_middleware(summarizer=writer)._acreate_summary(_dialogue("old", 30))

    [summary_input] = _summary_inputs(writer.seen)
    assert 12_000 < len(summary_input) / 4 < 16_000


async def test_chat_summary_keeps_its_12000_token_limit_after_an_agent_run():
    async def chat():
        return await _converse(
            SessionKind.CHAT,
            [
                [*_dialogue("old", 30), HumanMessage("第一個新問題")],
                [*_dialogue("new", 30), HumanMessage("第二個新問題")],
            ],
            ["FIRST-SUMMARY", "回答一", "SECOND-SUMMARY", "回答二"],
            limit=64_000,
        )

    def contents(seen):
        return [[(m.type, m.content) for m in messages] for messages in seen]

    before, before_notices = await chat()
    await _converse(SessionKind.AGENT, _LONG_THEN_SHORT, ["Summary", "回答一", "回答二"])
    after, after_notices = await chat()

    first, second = _summary_inputs(before)
    assert _markers(first) == ["old-25", "old-26", "old-27"]
    assert _markers(second) == ["new-25", "new-26", "new-27"]
    assert "FIRST-SUMMARY" not in second

    def without_history_path(value):
        return re.sub(r"session_\w+", "session", str(value))

    assert without_history_path(contents(after)) == without_history_path(contents(before))
    assert after_notices == before_notices


@pytest.mark.parametrize("keep", [("messages", 2), ("tokens", 2), ("fraction", 0.2)])
@pytest.mark.parametrize("configured", [False, True], ids=["native", "qjudge"])
async def test_compaction_retains_tool_requests_with_both_results(tmp_path, keep, configured):
    history = [
        HumanMessage("Old question"), AIMessage("Old answer"), HumanMessage("Look up both"),
        AIMessage(content="", tool_calls=[
            {"name": "lookup", "args": {"id": 1}, "id": "first"},
            {"name": "lookup", "args": {"id": 2}, "id": "second"},
        ]),
        ToolMessage("First result", tool_call_id="first"),
        ToolMessage("Second result", tool_call_id="second"),
        AIMessage("Both results received"),
    ]
    model = GenericFakeChatModel(messages=iter([]), profile={"max_input_tokens": 10})
    events = asyncio.Queue()
    middleware_type = module._SafeSummarizationMiddleware if configured else module.SummarizationMiddleware
    middleware = middleware_type(
        model=model,
        backend=FilesystemBackend(root_dir=tmp_path, virtual_mode=True),
        trigger=("messages", 4), keep=keep,
        token_counter=lambda messages: len(messages),
        summarizer=lambda messages: "Summary of the old conversation",
        **({"event_queue": events} if configured else {}),
    )
    requests = []

    async def handle(request):
        requests.append(request)
        return ModelResponse(result=[AIMessage("Complete")])

    await middleware.awrap_model_call(
        ModelRequest(model=model, messages=history, state={"messages": history}, tools=[]),
        handle,
    )

    assert len(requests) == 1
    compacted = requests[0].messages
    assert "Summary of the old conversation" in compacted[0].content
    assert [call["id"] for call in compacted[1].tool_calls] == ["first", "second"]
    assert [message.tool_call_id for message in compacted if isinstance(message, ToolMessage)] == ["first", "second"]
    assert compacted[-1].content == "Both results received"
    if configured:
        assert [events.get_nowait()["type"] for _ in range(events.qsize())] == [
            "summarization_started", "summarization_ended",
        ]
