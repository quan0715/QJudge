"""Recover an incomplete tool exchange without discarding conversation history."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncGenerator, Callable
from typing import Any

from langchain_core.messages import AIMessage, ToolMessage
from langgraph.types import Overwrite
from openai import BadRequestError

logger = logging.getLogger(__name__)


def _may_be_history_error(exc: BaseException) -> bool:
    """Only an upstream invalid request can trigger a check of the actual history."""
    if isinstance(exc, BaseExceptionGroup):
        return all(_may_be_history_error(child) for child in exc.exceptions)
    if not isinstance(exc, BadRequestError):
        return False
    # Some compatible APIs only identify a generic invalid request. An
    # unrelated parameter or a specific error such as a context limit rules it out.
    if exc.param and str(exc.param).split("[", 1)[0].split(".", 1)[0] not in ("messages", "input"):
        return False
    return exc.code in (None, "invalid_request_error", "invalid_chat_history", "missing_tool_responses")


def _complete_exchanges(messages: list) -> list | None:
    """Insert missing results beside their calls, leaving existing messages intact."""
    responses = {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}
    seen: set[str] = set()
    repaired = []
    for message in messages:
        repaired.append(message)
        if not isinstance(message, AIMessage):
            continue
        for call in message.tool_calls:
            call_id = call.get("id")
            if not call_id or call_id in seen:
                return None  # Ambiguous pairing. Leave the entire checkpoint alone.
            seen.add(call_id)
            if call_id not in responses:
                repaired.append(ToolMessage(
                    tool_call_id=call_id, name=call.get("name"), status="error",
                    content="Result unavailable after an interrupted operation. Verify the current state before retrying.",
                ))
    return repaired if len(repaired) > len(messages) else None


async def _repair(agent: Any, config: dict[str, Any]) -> bool:
    try:
        state = await agent.aget_state(config)
        # Paused approvals and questions intentionally have unanswered calls.
        if state.interrupts or any(task.interrupts for task in state.tasks):
            return False
        messages = state.values.get("messages", [])
        repaired = _complete_exchanges(messages)
        if repaired is None:
            return False
        # Appending at the end of a later turn still leaves an invalid provider
        # history. Write a new version of just this channel in its original order.
        await agent.aupdate_state(config, {"messages": Overwrite(repaired)})
        return True
    except Exception:
        logger.warning("Could not repair incomplete tool history", exc_info=True)
        return False


class CheckpointRecoveryManager:
    """Retry an initial model request at most once after a verified repair."""

    def __init__(self, *, checkpointer: Any) -> None:
        if checkpointer is None:
            raise RuntimeError("CheckpointRecoveryManager requires initialized checkpointer")

    async def stream_with_recovery(
        self,
        *,
        run_stream: Callable[[], AsyncGenerator[dict[str, Any], None]],
        agent: Any,
        config: dict[str, Any],
        thread_id: str,
        passthrough_predicate: Callable[[BaseException], bool] | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        emitted = False
        try:
            async for event in run_stream():
                emitted = True
                yield event
        except asyncio.CancelledError:
            await _repair(agent, config)
            raise
        except Exception as exc:
            if emitted or (passthrough_predicate and passthrough_predicate(exc)):
                raise
            if not _may_be_history_error(exc) or not await _repair(agent, config):
                raise
            logger.info("Repaired incomplete tool history for thread %s", thread_id)
            async for event in run_stream():
                yield event
