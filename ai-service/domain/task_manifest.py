"""Task settings captured alongside the originating user message."""
from typing import Any


RUN_TASK_MANIFEST = "_run_task_manifest"


def _is_legacy_blind_prompt(value: Any) -> bool:
    return (
        isinstance(value, str)
        and "- 這是 blind grading：" in value
        and "`grade.csv` 已由 QJudge Paper CLI 建立" in value
    )


def snapshot_task_manifest(context: dict[str, Any], *, legacy_prompt: str | None = None) -> dict[str, Any]:
    manifest = context.get("task_manifest")
    if not isinstance(manifest, dict):
        manifest = {}

    # Earlier paper clients identified blind exams in the prompt. The original
    # message survives even if a later edit replaced the session manifest.
    if _is_legacy_blind_prompt(legacy_prompt) or (
        manifest.get("task_type") == "grading.question" and _is_legacy_blind_prompt(manifest.get("prompt"))
    ):
        return {"task_type": "grading.question", "tool_policy": {"allow_remote_tools": False}}

    return {key: manifest[key] for key in ("task_type", "context", "tool_policy") if key in manifest}
