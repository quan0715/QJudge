"""Read-only MCP tool for the gradebook, coding standings and submissions."""

from typing import Any, Literal
from urllib.parse import urlencode

from django_client import (
    _APIError,
    _error,
    _quote,
    _require_contest_id,
    _require_uuid,
    _tool_error,
    _unwrap_envelope,
    django_api,
)
from mcp.server.mcpserver import Context, MCPServer
from mcp.types import ToolAnnotations

_TOOL = "qjudge_results"
_PAGE_SIZE = 100
_STANDING_FIELDS = (
    "rank", "display_name", "anonymous_name", "solved", "total_score", "time",
    "started_at", "has_finished_exam", "problems",
)
_SUBMISSION_FIELDS = (
    "user_id", "username", "problem_id", "problem_title",
    "language", "status", "score", "exec_time", "memory_usage", "created_at",
)
_CASE_FIELDS = (
    "status", "is_hidden", "input", "expected_output", "output",
    "error_message", "exec_time", "memory_usage",
)


def _invalid(what: str) -> dict[str, Any]:
    return _error(f"Invalid {what} payload", status=502)


def _has_lists(payload: Any, *keys: str) -> bool:
    return isinstance(payload, dict) and all(isinstance(payload.get(key), list) for key in keys)


def _pick(row: dict[str, Any], fields: tuple[str, ...]) -> dict[str, Any]:
    return {field: row[field] for field in fields if field in row}


def _project_standing(row: dict[str, Any]) -> dict[str, Any]:
    """Name the student without the account details (email, login times) the API embeds."""
    user = row.get("user") or {}
    return {"user_id": user.get("id"), "username": user.get("username"), **_pick(row, _STANDING_FIELDS)}


def _project_submission(raw: dict[str, Any]) -> dict[str, Any]:
    user = raw.get("user") or {}
    problem = raw.get("problem") or {}
    return {
        "submission_id": raw.get("id"),
        "contest_id": raw.get("contest"),
        "user_id": user.get("id"),
        "username": user.get("username"),
        "problem_id": problem.get("id"),
        "problem_title": problem.get("title"),
        **_pick(raw, (
            "language", "status", "score", "exec_time", "memory_usage",
            "error_message", "created_at", "code", "total_test_cases",
        )),
        "cases": [_pick(case, _CASE_FIELDS) for case in raw["results"]],
    }


async def qjudge_results(
    action: Literal["gradebook", "standings", "list_submissions", "get_submission"],
    ctx: Context,
    classroom_id: str | None = None,
    contest_id: str | None = None,
    submission_id: str | None = None,
    problem_id: str | None = None,
    user_id: int | None = None,
    status: str | None = None,
    page: int = 1,
) -> Any:
    """Read class grades, coding standings and code submissions. Never changes anything.

    Reads student results from the connected, independently administered QJudge
    service. Every account sees only what it can see on the QJudge website.

    Actions:
      gradebook        — Every student's total score in every exam of one classroom
                         (required: classroom_id). Classroom teachers and TAs only.
                         A null score means the student did not take that exam; it is
                         not a zero. When an exam has assigned_student_ids, students
                         outside that list were never assigned to it.
      standings        — Per-problem scores of one coding exam (required: contest_id).
                         Each standing's problems is keyed by the id in the problems list.
                         Students see classmates under anonymous names.
      list_submissions — Submissions of one coding exam, newest first, 100 per page
                         (required: contest_id; optional: problem_id, user_id, status, page).
                         count is the total across pages. While next_page is not null
                         the list is incomplete: request that page before concluding.
      get_submission   — One submission's code and result per test case (required:
                         submission_id). Hidden cases have a null input and expected
                         output unless you manage the exam.

    problem_id is the ``problem_id`` field (not ``id``) from qjudge_contest_manager
    list_problems. user_id is the user_id field returned by the other actions.
    status is a judge code: AC, WA, TLE, MLE, RE, CE, KR, SE, pending or judging.

    For paper exams use gradebook for totals and qjudge_grading for answers and scoring.
    """
    if action == "gradebook":
        invalid = _require_uuid(
            classroom_id,
            field_name="classroom_id",
            tool_name=_TOOL,
            hint="Use qjudge_browse list_classrooms first to get classroom_id.",
        )
        if invalid:
            return invalid
        gradebook = _unwrap_envelope(
            await django_api("GET", f"/api/v1/classrooms/{classroom_id}/gradebook/", ctx, expect_envelope=True)
        )
        if isinstance(gradebook, _APIError):
            return gradebook
        return gradebook if _has_lists(gradebook, "contests", "students") else _invalid("gradebook")

    if action == "get_submission":
        if not (submission_id and submission_id.strip()):
            return _tool_error(tool_name=_TOOL, detail="submission_id is required")
        submission = await django_api("GET", f"/api/v1/submissions/{_quote(submission_id.strip())}/", ctx)
        if isinstance(submission, _APIError):
            return submission
        return _project_submission(submission) if _has_lists(submission, "results") else _invalid("submission")

    invalid = _require_contest_id(contest_id, _TOOL)
    if not invalid and action == "list_submissions" and problem_id:
        invalid = _require_uuid(problem_id, field_name="problem_id", tool_name=_TOOL)
    if invalid:
        return invalid
    if page < 1:
        return _tool_error(tool_name=_TOOL, detail="page starts at 1", status=400)
    contest = await django_api("GET", f"/api/v1/contests/{contest_id}/", ctx)
    if isinstance(contest, _APIError):
        return contest
    # A paper exam has no coding problems, so its empty list would read as "nobody took it".
    if not isinstance(contest, dict) or contest.get("contest_type") != "coding":
        return _tool_error(
            tool_name=_TOOL,
            detail=f"{action} only supports coding exams. For a paper exam use gradebook or qjudge_grading.",
            status=400,
        )

    if action == "standings":
        board = await django_api("GET", f"/api/v1/contests/{contest_id}/standings/", ctx)
        if isinstance(board, _APIError):
            return board
        if not _has_lists(board, "problems", "standings"):
            return _invalid("standings")
        return {"problems": board["problems"], "standings": [_project_standing(row) for row in board["standings"]]}

    # Without include_all the API silently drops everything older than 90 days.
    query: dict[str, Any] = {"contest": contest_id, "include_all": "true", "page_size": _PAGE_SIZE, "page": page}
    if problem_id:
        query["problem"] = problem_id
    if user_id is not None:
        query["user"] = user_id
    if status:
        query["status"] = status
    listing = await django_api("GET", f"/api/v1/submissions/?{urlencode(query)}", ctx)
    if isinstance(listing, _APIError):
        return listing
    if not _has_lists(listing, "results"):
        return _invalid("submission list")
    return {
        "count": listing.get("count"),
        "page": page,
        "next_page": page + 1 if listing.get("next") else None,
        "items": [{"submission_id": row.get("id"), **_pick(row, _SUBMISSION_FIELDS)} for row in listing["results"]],
    }


def register_results_tool(mcp: MCPServer) -> Any:
    """Register the results tool and return the raw function."""
    mcp.tool(
        annotations=ToolAnnotations(
            readOnlyHint=True,
            destructiveHint=False,
            idempotentHint=True,
            openWorldHint=True,
        )
    )(qjudge_results)
    return qjudge_results
