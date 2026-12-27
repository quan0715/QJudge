"""MCP-backed tool loading for DeepAgent."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import Awaitable
from contextlib import AsyncExitStack
from typing import Any

import httpx2
from langchain_core.tools import BaseTool, StructuredTool
from mcp import ClientSession, MCPError
from mcp.client.streamable_http import streamable_http_client
from mcp.types import REQUEST_TIMEOUT, CallToolResult, PaginatedRequestParams, Tool

from config import get_settings
from domain.ports import (
    McpAuthFailed,
    McpProtocolError,
    McpToolDiscoveryFailed,
    McpUnavailable,
)

logger = logging.getLogger(__name__)

_MAX_TOOL_DISCOVERY_PAGES = 100
_MAX_TOOL_DISCOVERY_TOOLS = 10_000


def _preview_for_log(value: Any, *, limit: int = 500) -> str:
    """Best-effort compact preview for logs (avoid giant payload spam)."""
    try:
        text = str(value)
    except Exception:
        text = repr(value)
    if len(text) <= limit:
        return text
    return f"{text[:limit]}...(truncated)"


class MCPToolProvider:
    """Connect to QJudge MCP and expose tools as LangChain tools."""

    def __init__(
        self,
        *,
        server_url: str,
        authorization_header: str | None = None,
        tool_policy: dict[str, Any] | None = None,
    ) -> None:
        self._server_url = server_url
        self._authorization_header = authorization_header
        self._denied_actions: dict[str, frozenset[str]] = {}
        self._task_scope: dict[str, Any] | None = None
        if isinstance(tool_policy, dict):
            if isinstance(tool_policy.get("task_scope"), dict):
                self._task_scope = tool_policy["task_scope"]
            for name, rule in tool_policy.items():
                actions = rule.get("deny_actions") if isinstance(rule, dict) else None
                if isinstance(actions, list):
                    self._denied_actions[name] = frozenset(a for a in actions if isinstance(a, str))
        self._stack: AsyncExitStack | None = None
        self._session: ClientSession | None = None
        self._http_auth_error: httpx2.HTTPStatusError | None = None

    async def _capture_auth_rejection(self, response: httpx2.Response) -> None:
        # The SDK maps non-2xx responses to generic JSON-RPC errors. Record the
        # auth status without raising inside its background transport task.
        if response.status_code in {401, 403}:
            self._http_auth_error = httpx2.HTTPStatusError(
                "MCP rejected the delegated credential",
                request=response.request,
                response=response,
            )

    async def _request(self, operation: Awaitable[Any], *, timeout: float) -> Any:
        try:
            return await asyncio.wait_for(operation, timeout=timeout)
        except Exception as exc:
            if self._http_auth_error is not None:
                raise self._http_auth_error from exc
            raise

    async def __aenter__(self) -> "MCPToolProvider":
        await self._connect()
        try:
            await self._initialize()
        except Exception:
            await self._close()
            raise
        return self

    async def _connect(self) -> None:
        # Concurrent tool calls share one bearer credential. Keep a rejection
        # latched until reconnecting so another call cannot erase its status.
        self._http_auth_error = None
        stack = AsyncExitStack()
        headers: dict[str, str] = {}
        if self._authorization_header:
            headers["Authorization"] = self._authorization_header

        try:
            http_client = await stack.enter_async_context(
                httpx2.AsyncClient(
                    headers=headers,
                    timeout=httpx2.Timeout(30, read=300),
                    event_hooks={"response": [self._capture_auth_rejection]},
                )
            )
            read_stream, write_stream = await stack.enter_async_context(
                streamable_http_client(
                    self._server_url,
                    http_client=http_client,
                )
            )
            session = ClientSession(read_stream, write_stream)
            await stack.enter_async_context(session)
        except Exception:
            await stack.aclose()
            raise

        self._stack = stack
        self._session = session

    async def _initialize(self) -> None:
        settings = get_settings()
        session = self._require_session()
        await self._request(
            session.initialize(),
            timeout=max(0.5, settings.mcp_initialize_timeout_seconds),
        )

    async def __aexit__(self, exc_type, exc, tb) -> None:
        await self._close()

    async def _close(self) -> None:
        if self._stack is not None:
            try:
                await self._stack.aclose()
            except Exception as close_exc:
                # MCP client may send a cleanup request during close; ignore errors
                # (e.g. 401 on the teardown POST) since the work is already done.
                logger.debug("MCP session close error (ignored): %s", close_exc)
        self._stack = None
        self._session = None

    async def load_tools(self) -> list[BaseTool]:
        """Load all MCP tool definitions and wrap them for LangChain."""
        tools = await self._list_tool_definitions()
        return [self._build_langchain_tool(tool) for tool in tools]

    async def probe(self) -> None:
        """Initialize MCP and validate every tool discovery page, then close."""
        try:
            await self._connect()
        except Exception as exc:
            raise _map_connection_error(exc) from exc

        try:
            try:
                await self._initialize()
            except Exception as exc:
                raise _map_initialize_error(exc) from exc

            try:
                await self._list_tool_definitions(validate=True)
            except (McpAuthFailed, McpUnavailable):
                raise
            except Exception as exc:
                raise _map_discovery_error(exc) from exc
        finally:
            await self._close()

    async def _list_tool_definitions(self, *, validate: bool = False) -> list[Tool]:
        settings = get_settings()
        session = self._require_session()
        tools: list[Tool] = []
        cursor: str | None = None
        seen_cursors: set[str] = set()
        pages_read = 0

        while True:
            if pages_read >= _MAX_TOOL_DISCOVERY_PAGES:
                raise ValueError("MCP tool discovery exceeded the page limit")
            result = await self._request(
                session.list_tools(params=PaginatedRequestParams(cursor=cursor)),
                timeout=max(0.5, settings.mcp_list_tools_timeout_seconds),
            )
            pages_read += 1
            if validate:
                _validate_tool_page(result)
            if len(tools) + len(result.tools) > _MAX_TOOL_DISCOVERY_TOOLS:
                raise ValueError("MCP tool discovery exceeded the tool limit")
            tools.extend(result.tools)
            next_cursor = result.next_cursor
            if not next_cursor:
                break
            if next_cursor in seen_cursors:
                raise ValueError("MCP tool discovery repeated a pagination cursor")
            seen_cursors.add(next_cursor)
            cursor = next_cursor

        return tools

    def _build_langchain_tool(self, tool_def: Tool) -> BaseTool:
        description = tool_def.description or f"MCP tool: {tool_def.name}"
        args_schema = tool_def.input_schema or {"type": "object", "properties": {}}

        async def _invoke(**kwargs: Any) -> Any:
            policy_error = self._policy_error(tool_def.name, kwargs or {})
            if policy_error is not None:
                logger.warning(
                    "mcp_tool %s blocked by tool policy args=%s detail=%s",
                    tool_def.name,
                    _preview_for_log(kwargs),
                    policy_error["detail"],
                )
                return policy_error
            try:
                result = await self._call_tool(tool_def.name, kwargs or None)
            except Exception as exc:
                detail = f"{type(exc).__name__}: {exc!r}"
                logger.exception(
                    "mcp_tool %s transport exception args=%s detail=%s",
                    tool_def.name,
                    _preview_for_log(kwargs),
                    detail,
                )
                return {
                    "is_error": True,
                    "detail": f"MCP transport error in {tool_def.name}",
                    "exception": detail,
                }

            formatted = _format_tool_result(result)
            if self._task_scope is not None:
                # Filter here, before both the model and the run's tool history.
                if tool_def.name in {"qjudge_grading", "qjudge_results"}:
                    formatted = _grading_task_view(formatted)
                elif (tool_def.name == "qjudge_contest_manager" and kwargs.get("action") == "get_detail"
                      and self._task_scope.get("kind") in {"grade", "analyze"}):
                    formatted = _grading_task_view(formatted, contest=True)
            if result.is_error:
                logger.warning(
                    "mcp_tool %s unsuccessful args=%s payload=%s",
                    tool_def.name,
                    _preview_for_log(kwargs),
                    _preview_for_log(formatted),
                )
            else:
                logger.info("mcp_tool %s ok", tool_def.name)
            return formatted

        return StructuredTool(
            name=tool_def.name,
            description=description,
            args_schema=args_schema,
            coroutine=_invoke,
        )

    def _policy_error(
        self,
        tool_name: str,
        arguments: dict[str, Any],
    ) -> dict[str, Any] | None:
        action = arguments.get("action")
        denied = isinstance(action, str) and action in self._denied_actions.get(tool_name, ())
        if self._task_scope is not None:
            # Enforce this on older tasks as well as on new manifests. No
            # classroom-wide result, individual submission or appeal is needed.
            denied |= tool_name == "qjudge_appeals"
            if tool_name == "qjudge_results":
                denied |= (self._task_scope.get("kind") not in {"grade", "analyze"}
                           or action not in ("standings", "list_submissions"))
            contest_id = self._task_scope.get("contest_id")
            if contest_id and (
                "contest_id" in arguments or tool_name in {
                    "qjudge_exam", "qjudge_grading", "qjudge_results", "qjudge_contest_manager", "qjudge_coding_problems",
                }
            ):
                denied |= arguments.get("contest_id") != contest_id
            # batch_create can also replace a paper, despite its name.
            if tool_name == "qjudge_exam" and action == "batch_create":
                denied |= arguments.get("mode") not in (None, "append")
        if denied:
            return {
                "is_error": True,
                "error_code": "TOOL_ACTION_DENIED",
                "detail": (
                    f"{tool_name} action `{action}` is blocked by the current "
                    "run policy."
                ),
            }
        return None

    async def _call_tool(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None,
    ) -> CallToolResult:
        settings = get_settings()
        session = self._require_session()
        return await self._request(
            session.call_tool(tool_name, arguments=arguments),
            timeout=max(0.5, settings.mcp_call_tool_timeout_seconds),
        )

    def _require_session(self) -> ClientSession:
        if self._session is None:
            raise RuntimeError("MCP session is not initialized")
        return self._session


# The public MCP projections include usernames even in projection="grading".
# Keep the answer ID, rather than the student identity, for teacher follow-up.
_GRADING_FIELDS = frozenset("""
    index exam_answer_id question_id question_prompt question_type max_score
    answer answer_text text selected blanks values is_correct score original_score
    count items responses kind score_bands grading_progress graded total
    option_distribution label percent omitted_count contest contest_type participant_count
    completed_count summary average_score median_score max_total_score score_distribution
    questions order question_label title score_policy answer_count missing_count score_rate
    zero_rate full_rate status objective_stats correct_rate subjective_stats
    graded_count pending_count grading_rate min max range
    standings rank solved total_score has_finished_exam page next_page problem_id
    problem_title language exec_time memory_usage
""".split())
_EMAIL = re.compile(r"[\w.+-]+@[\w.-]+\.[\w-]+")


def _grading_task_view(payload: Any, *, contest: bool = False) -> dict[str, Any]:
    """Fail closed on unknown wire shapes. Never pass through raw student records."""
    if isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except ValueError:
            payload = None
    if isinstance(payload, dict) and "result" in payload and not payload.get("is_error"):
        payload = payload["result"]
    error = {"is_error": True, "detail": "Grading data unavailable"}
    if not isinstance(payload, dict) or payload.get("error") or payload.get("is_error"):
        return error
    if contest:
        # Contest detail otherwise carries assigned_student_ids and the owner account.
        keys = {"id", "name", "contest_type", "participant_count", "exam_questions_count", "has_exam_attempts"}
        return {k: v for k, v in payload.items() if k in keys and isinstance(v, (str, int, bool))}
    if not {"items", "responses", "questions", "standings"}.intersection(payload):
        return error

    def project(value: Any) -> Any:
        if isinstance(value, list):
            return [project(item) for item in value]
        if isinstance(value, dict):
            return {k: project(v) for k, v in value.items() if k in _GRADING_FIELDS}
        if isinstance(value, str):
            return _EMAIL.sub("[email]", value)
        return value

    return project(payload)


def _format_tool_result(result: CallToolResult) -> Any:
    """Normalise MCP tool results into a compact JSON-serialisable shape."""
    payload: Any
    if result.structured_content is not None:
        payload = result.structured_content
    else:
        payload = _flatten_content_blocks(result.content)

    if result.is_error:
        # Some MCP transports return an empty string for bare ToolError.
        if payload in ("", None, []):
            payload = "MCP tool failed with empty error message"
        if isinstance(payload, dict):
            return {
                "is_error": True,
                **payload,
            }
        return {
            "is_error": True,
            "content": payload,
        }
    return payload


def _flatten_content_blocks(blocks: list[Any]) -> Any:
    text_parts: list[str] = []
    serialised_blocks: list[Any] = []

    for block in blocks:
        text = getattr(block, "text", None)
        if isinstance(text, str):
            text_parts.append(text)
            continue

        if hasattr(block, "model_dump"):
            serialised_blocks.append(block.model_dump(exclude_none=True, by_alias=True))
            continue

        if isinstance(block, dict):
            serialised_blocks.append(block)
            continue

        serialised_blocks.append(str(block))

    if text_parts and not serialised_blocks:
        return "\n".join(part for part in text_parts if part)
    if text_parts:
        serialised_blocks.insert(0, {"text": "\n".join(part for part in text_parts if part)})
    return serialised_blocks


def _validate_tool_page(result: Any) -> None:
    tools = getattr(result, "tools", None)
    cursor = getattr(result, "next_cursor", None)
    if not isinstance(tools, list):
        raise ValueError("MCP list_tools response has no tool list")
    if cursor is not None and not isinstance(cursor, str):
        raise ValueError("MCP list_tools cursor is malformed")
    for tool in tools:
        if not isinstance(getattr(tool, "name", None), str) or not tool.name:
            raise ValueError("MCP tool name is malformed")
        if not isinstance(getattr(tool, "input_schema", None), dict):
            raise ValueError(f"MCP tool {tool.name} has a malformed input schema")


def _walk_exceptions(exc: BaseException):
    yield exc
    if isinstance(exc, BaseExceptionGroup):
        for child in exc.exceptions:
            yield from _walk_exceptions(child)


def _is_auth_error(exc: BaseException) -> bool:
    return any(
        (
            isinstance(item, httpx2.HTTPStatusError)
            and item.response.status_code in {401, 403}
        )
        or any(
            marker in str(item).lower()
            for marker in ("401", "403", "unauthorized", "forbidden")
        )
        for item in _walk_exceptions(exc)
    )


def _is_connectivity_error(exc: BaseException) -> bool:
    return any(
        isinstance(
            item,
            (
                asyncio.TimeoutError,
                ConnectionError,
                OSError,
                httpx2.TransportError,
            ),
        )
        or (isinstance(item, MCPError) and item.code == REQUEST_TIMEOUT)
        for item in _walk_exceptions(exc)
    )


def _map_connection_error(exc: BaseException):
    if _is_auth_error(exc):
        return McpAuthFailed("MCP rejected the delegated credential")
    return McpUnavailable("MCP connection failed")


def _map_initialize_error(exc: BaseException):
    if _is_auth_error(exc):
        return McpAuthFailed("MCP rejected the delegated credential")
    if _is_connectivity_error(exc):
        return McpUnavailable("MCP initialize timed out or disconnected")
    return McpProtocolError("MCP initialize failed")


def _map_discovery_error(exc: BaseException):
    if _is_auth_error(exc):
        return McpAuthFailed("MCP rejected the delegated credential")
    if _is_connectivity_error(exc):
        return McpUnavailable("MCP tool discovery timed out or disconnected")
    return McpToolDiscoveryFailed("MCP tool discovery failed")
