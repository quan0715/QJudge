"""Adapter for translating LangGraph interrupt state into approval payloads."""

from __future__ import annotations

from typing import Any


def extract_interrupt_type(state: Any) -> str | None:
    """Return the interrupt type ("approval" or "ask_user") from state, or None."""
    interrupts = getattr(state, "interrupts", None)
    if not interrupts:
        return None

    interrupt_val = interrupts[0].value
    if not isinstance(interrupt_val, dict):
        return None

    return interrupt_val.get("type")


def extract_approval_payload(state: Any) -> tuple[list[dict], list[dict]]:
    """Return (action_requests, review_configs) from LangGraph state interrupts."""
    interrupts = getattr(state, "interrupts", None)
    if not interrupts:
        return ([], [])

    interrupt_val = interrupts[0].value
    if not isinstance(interrupt_val, dict):
        return ([], [])

    action_requests = interrupt_val.get("action_requests", [])
    review_configs = interrupt_val.get("review_configs", [])
    return (
        action_requests if isinstance(action_requests, list) else [],
        review_configs if isinstance(review_configs, list) else [],
    )


def extract_question_payload(state: Any) -> tuple[str, list[str], str]:
    """Return (question, options, input_type) from an ask_user interrupt.

    Returns empty defaults when no question interrupt is found.
    """
    interrupts = getattr(state, "interrupts", None)
    if not interrupts:
        return ("", [], "text")

    interrupt_val = interrupts[0].value
    if not isinstance(interrupt_val, dict):
        return ("", [], "text")

    question = interrupt_val.get("question", "")
    options = interrupt_val.get("options", [])
    input_type = interrupt_val.get("input_type", "text")
    return (
        question if isinstance(question, str) else "",
        options if isinstance(options, list) else [],
        input_type if isinstance(input_type, str) else "text",
    )


def resume_target(
    state: Any, pause: dict[str, Any] | None, *, answering: bool,
) -> str | None:
    """Resolve the one pending interrupt that was actually presented.

    A checkpoint written before interrupt IDs were saved can be matched by
    its structured pause. Ambiguous legacy pauses must be presented again.
    """
    pause = pause or {}
    pending = state.interrupts
    expected = pause.get("interrupt_id")
    matches = []
    for item in pending:
        if expected is not None and item.id != expected:
            continue
        value = item.value
        if not isinstance(value, dict) or (value.get("type") == "ask_user") != answering:
            continue
        if answering:
            fields = {"question": "", "input_type": "text", "options": []}
        else:
            if not value.get("action_requests"):
                continue
            fields = {"action_requests": [], "review_configs": []}
        if pause and any(pause.get(k, default) != value.get(k, default) for k, default in fields.items()):
            continue
        matches.append(item.id)
    return matches[0] if len(matches) == 1 else None
