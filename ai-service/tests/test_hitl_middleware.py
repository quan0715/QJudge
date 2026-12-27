"""Tests for ActionAwareHITLMiddleware.

The middleware wraps LangGraph's ``interrupt()`` primitive, so these tests
patch it with a mock that deterministically returns decisions. The goal is to
verify the filter (name + args.action) and the decision-handling logic
independent of a running LangGraph instance.
"""

from __future__ import annotations

import json
import os
from unittest.mock import Mock, patch

import pytest

os.environ.setdefault("DEEPSEEK_API_KEY", "test-deepseek-key")

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage  # noqa: E402

from infrastructure.agent.approval_policy import WRITE_ACTIONS  # noqa: E402
from infrastructure.agent.hitl_middleware import ActionAwareHITLMiddleware  # noqa: E402


def _make_state(*tool_calls: dict) -> dict:
    """Build an AgentState-compatible dict with an AIMessage containing tool_calls."""
    ai_msg = AIMessage(content="", tool_calls=list(tool_calls))
    return {"messages": [HumanMessage(content="ping"), ai_msg]}


def _make_middleware() -> ActionAwareHITLMiddleware:
    return ActionAwareHITLMiddleware(
        write_actions=WRITE_ACTIONS,
        allowed_decisions=["approve", "edit", "reject"],
    )


def _tool_call(name: str, args: dict, call_id: str = "call_1") -> dict:
    return {"type": "tool_call", "name": name, "args": args, "id": call_id}


@pytest.mark.parametrize("different_turn", [True, False])
def test_task_review_binds_server_read_and_never_trusts_model_version(different_turn):
    target = {"contest_id": "c", "question_id": "q"}
    get = _tool_call("qjudge_exam", {"action": "get", **target}, "get")
    edit = _tool_call("qjudge_exam", {
        "action": "update", **target, "expected_revision": "guessed", "prompt": "Edit",
    })
    state = _make_state(get)
    state["messages"].append(ToolMessage(
        content='{"result":{"id":"q","contest":"c","updated_at":"server"}}',
        name="qjudge_exam", tool_call_id="get",
    ))
    if different_turn:
        state["messages"].append(HumanMessage(content="new turn"))
    state["messages"].append(AIMessage(content="", tool_calls=[edit]))
    middleware = ActionAwareHITLMiddleware(write_actions=WRITE_ACTIONS, guard_question_versions=True)
    with patch("infrastructure.agent.hitl_middleware.interrupt",
               return_value={"decisions": [{"type": "approve"}]}) as pause:
        result = middleware.after_model(state, Mock())
    if different_turn:
        pause.assert_not_called()
        assert result["messages"][0].status == "error"
    else:
        assert pause.call_args.args[0]["action_requests"][0]["args"]["expected_revision"] == "server"
        assert result["messages"][0].tool_calls[0]["args"]["expected_revision"] == "server"


@pytest.mark.parametrize("feedback", [None, 'User rejected the tool call for "qjudge_exam"', '{"id":"q1"}'])
def test_task_review_keeps_teacher_feedback_separate_from_a_tool_result(feedback):
    middleware = ActionAwareHITLMiddleware(write_actions=WRITE_ACTIONS, guard_question_versions=True)
    call = _tool_call("qjudge_exam", {"action": "create"})
    decision = {"type": "reject", "message": feedback}
    with patch("infrastructure.agent.hitl_middleware.interrupt", return_value={"decisions": [decision]}):
        result = middleware.after_model(_make_state(call), Mock())
    [reply] = [msg for msg in result["messages"] if isinstance(msg, ToolMessage)]
    assert reply.status == "error"
    assert reply.tool_call_id == call["id"]
    assert json.loads(reply.content)["teacher_review"] == {"decision": "reject", "feedback": feedback}


class TestWriteActionFiltering:
    @pytest.mark.parametrize("count", [1, 3])
    def test_exam_drafts_pause_for_review_before_creation(self, count):
        items = [
            {"question_type": "short_answer", "prompt": f"Question {i}", "score": 5}
            for i in range(count)
        ]
        action = (
            {"action": "create", **items[0]}
            if count == 1
            else {"action": "batch_create", "mode": "append", "items": items}
        )
        args = {"contest_id": "exam-1", **action}
        state = _make_state(_tool_call("qjudge_exam", args))
        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "reject"}]},
        ) as pause:
            result = _make_middleware().after_model(state, Mock())

        pause.assert_called_once()
        (request,) = pause.call_args.args[0]["action_requests"]
        assert request["name"] == "qjudge_exam"
        assert request["args"] == args
        assert result["messages"][-1].status == "error"

    def test_grade_action_triggers_interrupt(self):
        mw = _make_middleware()
        state = _make_state(
            _tool_call("qjudge_grading", {"action": "grade", "score": 90})
        )
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "approve"}]},
        ) as fake_interrupt:
            mw.after_model(state, runtime)

        assert fake_interrupt.call_count == 1
        payload = fake_interrupt.call_args.args[0]
        assert len(payload["action_requests"]) == 1
        assert payload["action_requests"][0]["name"] == "qjudge_grading"
        assert payload["action_requests"][0]["args"]["action"] == "grade"
        assert payload["review_configs"][0]["action_name"] == "qjudge_grading"
        assert payload["review_configs"][0]["allowed_decisions"] == ["approve", "edit", "reject"]

    def test_read_only_action_does_not_trigger(self):
        mw = _make_middleware()
        state = _make_state(
            _tool_call("qjudge_grading", {"action": "list_answers", "contest_id": "c1"})
        )
        runtime = Mock()

        with patch("infrastructure.agent.hitl_middleware.interrupt") as fake_interrupt:
            result = mw.after_model(state, runtime)

        fake_interrupt.assert_not_called()
        assert result is None

    def test_coding_create_triggers_interrupt(self):
        mw = _make_middleware()
        state = _make_state(
            _tool_call("qjudge_coding_problems", {"action": "create", "title": "New Problem"})
        )
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "approve"}]},
        ) as fake_interrupt:
            mw.after_model(state, runtime)

        fake_interrupt.assert_called_once()
        assert fake_interrupt.call_args.args[0]["action_requests"][0]["name"] == "qjudge_coding_problems"

    def test_coding_get_does_not_trigger(self):
        mw = _make_middleware()
        state = _make_state(
            _tool_call("qjudge_coding_problems", {"action": "get", "problem_id": "p1"})
        )
        runtime = Mock()

        with patch("infrastructure.agent.hitl_middleware.interrupt") as fake_interrupt:
            result = mw.after_model(state, runtime)

        fake_interrupt.assert_not_called()
        assert result is None

    def test_unknown_tool_does_not_trigger(self):
        mw = _make_middleware()
        state = _make_state(
            _tool_call(
                "qjudge_code_runner",
                {"problem_id": "p1", "language": "python", "code": "print(1)"},
            )
        )
        runtime = Mock()

        with patch("infrastructure.agent.hitl_middleware.interrupt") as fake_interrupt:
            result = mw.after_model(state, runtime)

        fake_interrupt.assert_not_called()
        assert result is None


class TestDecisionProcessing:
    def test_approve_keeps_tool_call_unchanged(self):
        mw = _make_middleware()
        call = _tool_call("qjudge_grading", {"action": "grade", "score": 85}, "call_a")
        state = _make_state(call)
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "approve"}]},
        ):
            result = mw.after_model(state, runtime)

        assert result is not None
        messages = result["messages"]
        ai_msg = next(m for m in messages if isinstance(m, AIMessage))
        assert len(ai_msg.tool_calls) == 1
        assert ai_msg.tool_calls[0]["id"] == "call_a"
        # No synthetic ToolMessage appended on approve.
        assert not any(isinstance(m, ToolMessage) for m in messages)

    def test_reject_appends_error_tool_message(self):
        mw = _make_middleware()
        call = _tool_call("qjudge_grading", {"action": "grade", "score": 85}, "call_b")
        state = _make_state(call)
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "reject"}]},
        ):
            result = mw.after_model(state, runtime)

        messages = result["messages"]
        tool_messages = [m for m in messages if isinstance(m, ToolMessage)]
        assert len(tool_messages) == 1
        assert tool_messages[0].status == "error"
        assert tool_messages[0].tool_call_id == "call_b"
        assert tool_messages[0].content.strip()


class TestMixedToolCalls:
    def test_mixed_decisions_in_one_turn(self):
        mw = _make_middleware()
        original = {"action": "update", "contest_id": "c1", "question_id": "q1", "score": 10}
        edited = {**original, "score": 6}
        state = _make_state(
            _tool_call("qjudge_exam", original, "approved"),
            _tool_call("qjudge_exam", original, "edited"),
            _tool_call("qjudge_exam", original, "rejected"),
        )

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={
                "decisions": [
                    {"type": "approve"},
                    {"type": "edit", "edited_action": {"name": "qjudge_exam", "args": edited}},
                    {"type": "reject", "message": "Harder options"},
                ]
            },
        ):
            result = mw.after_model(state, Mock())

        ai_msg, *tool_messages = result["messages"]
        calls = {call["id"]: call for call in ai_msg.tool_calls}
        assert calls["approved"]["args"] == original
        assert calls["edited"]["name"] == "qjudge_exam"
        assert calls["edited"]["args"] == edited
        # Only the rejected call is answered here, so the other two still run.
        [rejection] = tool_messages
        assert rejection.tool_call_id == "rejected"
        assert rejection.content == "Harder options"
        assert rejection.status == "error"

    def test_only_write_calls_are_interrupted(self):
        mw = _make_middleware()
        write_call = _tool_call(
            "qjudge_coding_problems", {"action": "update", "problem_id": "p1"}, "w1"
        )
        read_call = _tool_call(
            "qjudge_contest_manager", {"action": "list_problems", "contest_id": "c1"}, "r1"
        )
        state = _make_state(write_call, read_call)
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "approve"}]},
        ) as fake_interrupt:
            result = mw.after_model(state, runtime)

        payload = fake_interrupt.call_args.args[0]
        # Only the write call is sent for approval.
        assert len(payload["action_requests"]) == 1
        assert payload["action_requests"][0]["args"]["action"] == "update"
        # Both calls survive on approve.
        ai_msg = next(m for m in result["messages"] if isinstance(m, AIMessage))
        ids = [tc["id"] for tc in ai_msg.tool_calls]
        assert ids == ["w1", "r1"]

    def test_single_decision_fans_out_to_multiple_writes(self):
        mw = _make_middleware()
        call_1 = _tool_call(
            "qjudge_coding_problems", {"action": "create", "title": "A"}, "c1"
        )
        call_2 = _tool_call(
            "qjudge_coding_problems", {"action": "update", "problem_id": "p2"}, "c2"
        )
        state = _make_state(call_1, call_2)
        runtime = Mock()

        with patch(
            "infrastructure.agent.hitl_middleware.interrupt",
            return_value={"decisions": [{"type": "reject"}]},
        ):
            result = mw.after_model(state, runtime)

        tool_messages = [m for m in result["messages"] if isinstance(m, ToolMessage)]
        # Fan-out: one decision applied to both writes.
        assert len(tool_messages) == 2
        assert {m.tool_call_id for m in tool_messages} == {"c1", "c2"}


class TestEmptyStates:
    def test_no_messages_returns_none(self):
        mw = _make_middleware()
        runtime = Mock()
        with patch("infrastructure.agent.hitl_middleware.interrupt") as fake_interrupt:
            result = mw.after_model({"messages": []}, runtime)
        assert result is None
        fake_interrupt.assert_not_called()

    def test_no_tool_calls_returns_none(self):
        mw = _make_middleware()
        runtime = Mock()
        state = {"messages": [HumanMessage(content="hi"), AIMessage(content="hello")]}
        with patch("infrastructure.agent.hitl_middleware.interrupt") as fake_interrupt:
            result = mw.after_model(state, runtime)
        assert result is None
        fake_interrupt.assert_not_called()


def test_reading_exam_domains_does_not_require_approval():
    assert not _make_middleware()._needs_interrupt(
        _tool_call("qjudge_contest_manager", {"action": "get_domains"})
    )


@pytest.mark.parametrize("action", ["create", "update", "reorder", "add_domains", "rename_domains", "delete_domains"])
def test_contest_writes_require_approval(action):
    assert _make_middleware()._needs_interrupt(
        _tool_call("qjudge_contest_manager", {"action": action})
    )


def test_appeal_send_requires_approval_and_reads_do_not():
    mw = _make_middleware()
    assert mw._needs_interrupt(_tool_call("qjudge_appeals", {"action": "send", "content": "請複核原答案"}))
    assert not mw._needs_interrupt(_tool_call("qjudge_appeals", {"action": "list"}))
    assert not mw._needs_interrupt(_tool_call("qjudge_appeals", {"action": "get", "appeal_id": 1}))


@pytest.mark.asyncio
async def test_aafter_model_delegates_to_sync():
    mw = _make_middleware()
    state = _make_state(_tool_call("qjudge_grading", {"action": "grade", "score": 60}))
    runtime = Mock()
    with patch(
        "infrastructure.agent.hitl_middleware.interrupt",
        return_value={"decisions": [{"type": "approve"}]},
    ) as fake_interrupt:
        result = await mw.aafter_model(state, runtime)
    assert result is not None
    fake_interrupt.assert_called_once()
