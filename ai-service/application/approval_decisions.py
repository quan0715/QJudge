"""Turn a teacher's per-call decisions into approved tool calls.

An edited call runs as an approved write, so only question content may differ
from the call the teacher was shown.
"""

from __future__ import annotations

from typing import Any

QUESTION_FIELDS = frozenset(
    {"question_type", "prompt", "explanation", "score", "options", "correct_answer"}
)
_TARGET_FIELDS = frozenset({"action", "contest_id", "question_id", "mode", "expected_revision"})
_EXISTING_GRADES_ACTIONS = frozenset({"regrade", "keep", "mark_pending"})
_EDITABLE_TOOL = "qjudge_exam"
_EDITABLE_FIELDS = {
    "create": QUESTION_FIELDS,
    "update": QUESTION_FIELDS | {"existing_grades_action"},
    "batch_create": frozenset({"items"}),
}
_MISSING = object()


class InvalidApprovalDecision(ValueError):
    """The posted decisions do not fit the paused tool calls."""


def resolve_decisions(
    action_requests: list[dict[str, Any]], decisions: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Return one middleware decision per request, in request order."""
    if len(decisions) != len(action_requests):
        raise InvalidApprovalDecision(
            f"Expected {len(action_requests)} decisions, got {len(decisions)}"
        )
    return [
        _resolve(request, decision)
        for request, decision in zip(action_requests, decisions, strict=True)
    ]


def _resolve(request: dict[str, Any], decision: dict[str, Any]) -> dict[str, Any]:
    decision_type = decision.get("type")
    if decision_type == "approve":
        if _sets_existing_grades(request):
            raise InvalidApprovalDecision(
                "existing_grades_action has to be chosen in an edit"
            )
        return {"type": "approve"}
    if decision_type == "reject":
        message = decision.get("message")
        if message is not None and not isinstance(message, str):
            raise InvalidApprovalDecision("message must be a string")
        if message is None or not message.strip():
            return {"type": "reject"}
        return {"type": "reject", "message": message}
    if decision_type == "edit":
        args = decision.get("args")
        _validate_edit(request, args)
        return {
            "type": "edit",
            "edited_action": {"name": request["name"], "args": args},
        }
    raise InvalidApprovalDecision("Unknown decision type")


def _sets_existing_grades(request: dict[str, Any]) -> bool:
    """Whether the model, not the teacher, chose what happens to saved grades."""
    args = request.get("args")
    return (
        request.get("name") == _EDITABLE_TOOL
        and isinstance(args, dict)
        and args.get("action") == "update"
        and args.get("existing_grades_action") is not None
    )


def _validate_edit(request: dict[str, Any], args: Any) -> None:
    original = request.get("args")
    if not isinstance(original, dict) or not isinstance(args, dict):
        raise InvalidApprovalDecision("args must be an object")
    action = original.get("action")
    editable = _EDITABLE_FIELDS.get(action) if isinstance(action, str) else None
    if request.get("name") != _EDITABLE_TOOL or editable is None:
        raise InvalidApprovalDecision("This tool call cannot be edited")
    if original.get("mode") == "overwrite":
        raise InvalidApprovalDecision("An overwrite batch cannot be edited")

    for field in _TARGET_FIELDS:
        before, after = original.get(field, _MISSING), args.get(field, _MISSING)
        # 1 == True in Python, so the types have to match as well.
        if type(before) is not type(after) or before != after:
            raise InvalidApprovalDecision(f"{field} must match the request")
    if set(args) - _TARGET_FIELDS - editable:
        raise InvalidApprovalDecision("args contain fields that cannot be edited")

    if action == "batch_create":
        _validate_items(original.get("items"), args.get("items"))
        return
    _validate_question({key: args[key] for key in QUESTION_FIELDS & set(args)})
    grades_action = args.get("existing_grades_action")
    if grades_action is not None and not (
        isinstance(grades_action, str) and grades_action in _EXISTING_GRADES_ACTIONS
    ):
        raise InvalidApprovalDecision("existing_grades_action is not supported")


def _validate_items(original: Any, items: Any) -> None:
    if not isinstance(original, list) or not isinstance(items, list):
        raise InvalidApprovalDecision("items must be a list")
    if not 0 < len(items) <= len(original):
        raise InvalidApprovalDecision("items cannot be empty or grow")
    for item in items:
        if not isinstance(item, dict) or set(item) - QUESTION_FIELDS:
            raise InvalidApprovalDecision("items may only contain question fields")
        _validate_question(item)


def _validate_question(fields: dict[str, Any]) -> None:
    # The tool treats null as "not given".
    given = {key: value for key, value in fields.items() if value is not None}
    if not given:
        raise InvalidApprovalDecision("At least one question field is required")
    for field, value in given.items():
        if not _has_tool_type(field, value):
            raise InvalidApprovalDecision(f"{field} has an unsupported value")


def _has_tool_type(field: str, value: Any) -> bool:
    if field == "score":
        return type(value) is int and value > 0
    if field == "options":
        return isinstance(value, list) and all(isinstance(item, str) for item in value)
    if field == "correct_answer":
        answers = value if isinstance(value, list) else [value]
        return all(type(answer) in (int, str) for answer in answers)
    return isinstance(value, str)
