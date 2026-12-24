"""Django API client and the error helpers shared by every tool."""

import asyncio
from typing import Any
from urllib.parse import quote
from uuid import UUID

import httpx
from config import DJANGO_BASE_URL, DJANGO_FORWARDED_PROTO
from mcp.server.mcpserver import Context

_HTTP_CLIENT: tuple[asyncio.AbstractEventLoop, httpx.AsyncClient] | None = None


def _http_client() -> httpx.AsyncClient:
    """Return the shared Django client, created once per running event loop."""
    global _HTTP_CLIENT
    loop = asyncio.get_running_loop()
    if _HTTP_CLIENT is None or _HTTP_CLIENT[0] is not loop:
        _HTTP_CLIENT = (loop, httpx.AsyncClient(timeout=30.0))
    return _HTTP_CLIENT[1]


class _APIError(dict):
    """Locally generated tool failure, never inferred from an untrusted body."""


def _error(detail: str, *, status: int | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = _APIError(error=True, detail=detail)
    if status is not None:
        payload["status"] = status
    return payload


def _help_hint(tool_name: str | None = None) -> str:
    if tool_name:
        return (
            f'For usage, call qjudge_browse(action="get_help", tool_name="{tool_name}").'
        )
    return 'For usage, call qjudge_browse(action="get_help").'


def _tool_error(
    *,
    tool_name: str,
    detail: str,
    status: int | None = None,
) -> dict[str, Any]:
    return _error(f"{detail} {_help_hint(tool_name)}", status=status)


def _is_uuid(value: str | None) -> bool:
    if not value or not isinstance(value, str):
        return False
    try:
        UUID(value)
        return True
    except (TypeError, ValueError):
        return False


def _require_uuid(
    value: str | None,
    *,
    field_name: str,
    tool_name: str,
    hint: str | None = None,
) -> dict[str, Any] | None:
    if not value:
        return _tool_error(tool_name=tool_name, detail=f"{field_name} is required")
    if _is_uuid(value):
        return None
    msg = f'{field_name} must be a UUID string, got "{value}".'
    if hint:
        msg = f"{msg} {hint}"
    return _tool_error(tool_name=tool_name, detail=msg, status=400)


def _require_contest_id(value: str | None, tool_name: str) -> dict[str, Any] | None:
    return _require_uuid(
        value,
        field_name="contest_id",
        tool_name=tool_name,
        hint="Use qjudge_browse list_contests or list_classroom_contests first to get contest_id.",
    )


def _field_errors(fields: dict[str, Any]) -> list[str]:
    errors = []
    for field, messages in fields.items():
        if isinstance(messages, list):
            errors.extend(f"{field}: {msg}" for msg in messages)
        elif isinstance(messages, str):
            errors.append(f"{field}: {messages}")
    return errors


def _format_django_errors(detail: Any) -> dict[str, Any]:
    """Convert Django error response into AI-friendly errors list.

    The API has three error shapes:
    - Enveloped domains: {errors: [{code, message, field, details}], meta: {...}}
    - Other domains (custom_exception_handler): {success: false, error: {code, message, details: {field: [...]}}}
    - Plain DRF ValidationError: {field: ["msg1", "msg2"]}
    """
    if not isinstance(detail, dict):
        return {"error": True, "detail": detail}

    if isinstance(detail.get("errors"), list):
        return {**detail, "error": True}

    # Handle custom_exception_handler wrapper: {success: false, error: {...}}
    inner_error = detail.get("error")
    if isinstance(inner_error, dict) and "message" in inner_error:
        details = inner_error.get("details")
        errors = _field_errors(details) if isinstance(details, dict) else []
        if errors:
            return {"error": True, "errors": errors}
        if inner_error["message"]:
            return {"error": True, "errors": [inner_error["message"]]}

    errors = _field_errors(detail)
    if errors:
        return {"error": True, "errors": errors}

    return {"error": True, "detail": detail}


async def django_api(
    method: str,
    path: str,
    ctx: Context,
    *,
    json_body: dict | None = None,
    timeout: float = 30.0,
    expect_envelope: bool = False,
) -> Any:
    """Call Django API with OAuth token passthrough.

    Never raises httpx errors — returns ``_error(...)`` so MCP does not wrap a bare
    exception with an empty ``str(e)`` (MCPServer: "Error executing tool ...: ").
    """
    headers: dict[str, str] = {"X-Forwarded-Proto": DJANGO_FORWARDED_PROTO}
    transport_request = getattr(ctx.request_context, "request", None)
    if transport_request and hasattr(transport_request, "headers"):
        auth_header = transport_request.headers.get("authorization", "")
        if auth_header:
            headers["Authorization"] = auth_header

    url = f"{DJANGO_BASE_URL}{path}"

    try:
        response = await _http_client().request(
            method=method,
            url=url,
            headers=headers,
            json=json_body,
            timeout=timeout,
        )
    except httpx.TimeoutException as e:
        return _error(f"Django HTTP timeout after {timeout}s: {e!r}", status=504)
    except httpx.RequestError as e:
        return _error(f"Django HTTP request failed: {e!r}", status=502)

    if response.status_code == 204:
        return _error("Invalid API response contract: empty body", status=502) if expect_envelope else {"status": "success"}

    try:
        body = response.json()
    except Exception:
        body = {"raw": response.text}

    if expect_envelope:
        key = "errors" if response.status_code >= 400 else "data"
        valid = isinstance(body, dict) and set(body) == {key, "meta"} and isinstance(body["meta"], dict)
        if valid and key == "errors":
            valid = isinstance(body["errors"], list) and bool(body["errors"]) and all(
                isinstance(item, dict) and isinstance(item.get("code"), str)
                and isinstance(item.get("message"), str) and "field" in item
                and (item["field"] is None or isinstance(item["field"], str))
                and isinstance(item.get("details"), dict)
                for item in body["errors"]
            )
        if not valid:
            return _error("Invalid API response contract", status=502)

    if response.status_code >= 400:
        result = _APIError(_format_django_errors(body))
        result["status"] = response.status_code
        return result

    return body


def _unwrap_envelope(payload: Any) -> Any:
    if isinstance(payload, _APIError):
        return payload
    if not isinstance(payload, dict) or set(payload) != {"data", "meta"} or not isinstance(payload["meta"], dict):
        return _error("Invalid API response contract", status=502)
    return payload["data"]


def _quote(value: Any) -> str:
    """Make an id safe to use as a single URL path segment."""
    return quote(str(value), safe="")


def _truncate_text(value: str, limit: int = 120) -> str:
    if len(value) <= limit:
        return value
    return value[: limit - 1].rstrip() + "…"
