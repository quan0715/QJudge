"""Every later write to the assistant message must keep the approval history."""

from __future__ import annotations

from uuid import uuid4

import pytest

from application.event_reducer import reduce_run_event
from domain.models import RunStatus
from infrastructure.database.models import MessageRow, RunRow
from infrastructure.database.repositories import (
    SqlAlchemyMessageRepository,
    _apply_run_projection,
    _message_from_row,
    run_from_row,
)


class SingleRowSession:
    def __init__(self, row: MessageRow | None) -> None:
        self.row = row

    async def scalar(self, _statement) -> MessageRow | None:
        return self.row

    async def flush(self) -> None:
        pass


def _rows() -> tuple[RunRow, MessageRow]:
    run_id, session_id = uuid4(), uuid4()
    run = RunRow(
        run_id=run_id,
        session_id=session_id,
        status="running",
        kind="chat",
        model_id="test-model",
        last_sequence=0,
        cancel_requested=False,
        pause_payload={},
        input_tokens=0,
        output_tokens=0,
    )
    message = MessageRow(
        session_id=session_id,
        ordinal=2,
        run_id=run_id,
        role="assistant",
        content="",
        metadata_={},
        stream_tail=None,
    )
    return run, message


def _apply(run: RunRow, message: MessageRow, event: dict) -> None:
    """Project one event the way append_event does, without a database."""
    buffer_text = event["type"] in {"thinking_delta", "agent_message_delta"}
    run.last_sequence += 1
    projection = reduce_run_event(
        run_from_row(run), _message_from_row(message, tail_only=buffer_text), event
    )
    _apply_run_projection(
        run, message, projection, run.last_sequence, buffer_text=buffer_text
    )


async def test_history_survives_every_later_metadata_write() -> None:
    run, message = _rows()
    repository = SqlAlchemyMessageRepository(SingleRowSession(message))
    message.content = "題目😀"
    message.stream_tail = {"content": "尾", "metadata": {"thinking": "想"}}

    await repository.record_decisions(
        run.run_id, [{"type": "reject", "message": "選項再難一點"}]
    )

    first = {
        "content_offset": 4,
        "decisions": [{"type": "reject", "message": "選項再難一點"}],
    }
    assert _message_from_row(message).metadata["approval_history"] == [first]
    assert _message_from_row(message).content == "題目😀尾"

    for event in (
        {"type": "agent_message_delta", "content": "再"},
        {"type": "thinking_delta", "content": "a" * 4096},
        {"type": "agent_message_delta", "content": "來"},
        {"type": "tool_call_started", "tool_name": "t", "tool_call_id": "1", "input_data": {}},
        {"type": "tool_call_finished", "tool_name": "t", "tool_call_id": "1", "result": {}},
        {"type": "todo_update", "todos": []},
        {"type": "usage_report", "input_tokens": 1, "output_tokens": 1},
        {"type": "awaiting_approval", "action_requests": []},
    ):
        _apply(run, message, event)
        assert _message_from_row(message).metadata["approval_history"] == [first], event

    await repository.record_decisions(run.run_id, [{"type": "edit"}])
    run.status = RunStatus.RUNNING.value
    _apply(run, message, {"type": "agent_message_delta", "content": "完成"})
    _apply(run, message, {"type": "run_completed"})

    assert message.content == "題目😀尾再來完成"
    assert message.metadata_["approval_history"] == [
        first,
        {"content_offset": 6, "decisions": [{"type": "edit"}]},
    ]


async def test_recording_decisions_requires_the_assistant_message() -> None:
    with pytest.raises(LookupError):
        await SqlAlchemyMessageRepository(SingleRowSession(None)).record_decisions(
            uuid4(), [{"type": "approve"}]
        )
