"""Approval policy for write-class tool actions requiring HITL review."""

from __future__ import annotations


WRITE_ACTIONS: dict[str, set[str]] = {
    "qjudge_grading": {"grade", "batch_grade", "ungrade"},
    "qjudge_appeals": {"send"},
    "qjudge_contest_manager": {"create", "update", "reorder", "add_domains", "rename_domains", "delete_domains"},
    "qjudge_coding_problems": {
        "create",
        "update",
        "delete",
    },
    "qjudge_exam": {
        "create",
        "update",
        "delete",
        "import_from_bank",
        "batch_create",
    },
}
