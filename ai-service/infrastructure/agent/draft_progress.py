"""Report the question number without streaming raw arguments or answers."""
from typing import Any

from pydantic_core import from_json


class DraftProgress:
    def __init__(self) -> None:
        self.calls: dict[tuple[str, int], tuple[str, int]] = {}

    def observe(self, event: dict[str, Any]) -> list[dict[str, Any]]:
        run = str(event.get("run_id", ""))
        if event.get("event") in {"on_chat_model_end", "on_chat_model_error"}:
            self.calls = {k: v for k, v in self.calls.items() if k[0] != run}
        if event.get("event") != "on_chat_model_stream" or (
            event.get("metadata") or {}
        ).get("lc_source") == "summarization":
            return []
        chunk = event.get("data", {}).get("chunk")
        updates = []
        for delta in getattr(chunk, "tool_call_chunks", None) or []:
            key = (run, delta.get("index") or 0)
            if delta.get("name") == "qjudge_exam":
                self.calls.setdefault(key, ("", 0))
            if key not in self.calls:
                continue
            raw, previous = self.calls[key]
            fragment = delta.get("args") or ""
            if not isinstance(fragment, str) or len(raw) + len(fragment) > 100_000:
                del self.calls[key]
                continue
            raw += fragment
            self.calls[key] = raw, previous
            # Inspect only structural boundaries in the partial JSON.
            if not any(c in fragment for c in '{"}'):
                continue
            try:
                args = from_json(raw, allow_partial=True)
            except ValueError:
                continue
            if not isinstance(args, dict):
                continue
            action = args.get("action")
            items = args.get("items")
            if action == "batch_create" and isinstance(items, list):
                number = len(items)
            elif action in ("create", "update"):
                number = 1
            else:
                continue
            if number > previous:
                self.calls[key] = raw, number
                updates.append({"type": "question_draft_progress", "number": number,
                                "editing": action == "update"})
        return updates
