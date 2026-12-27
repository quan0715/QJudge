"""Tests for MCP tool provider error handling and formatting."""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace

import httpx2
import pytest
from mcp import MCPError
from mcp.types import REQUEST_TIMEOUT, CallToolResult, ImageContent

os.environ.setdefault("DEEPSEEK_API_KEY", "test-deepseek-key")

from application.credential_service import (  # noqa: E402
    McpAuthFailed,
    McpProtocolError,
    McpToolDiscoveryFailed,
    McpUnavailable,
)
from infrastructure.mcp.provider import (  # noqa: E402
    MCPToolProvider,
    _format_tool_result,
)


@pytest.mark.parametrize("wire", ["object", "wrapped", "text"])
async def test_verification_reads_bounded_case_metadata_and_only_public_examples(monkeypatch, wire):
    from uuid import uuid4

    hidden_marker = str(uuid4())
    sample = {"input_data": "a\n", "output_data": "b\n", "weight_percent": 0,
              "order": 0, "is_sample": True, "is_hidden": False}
    hidden = dict(sample, input_data=hidden_marker * 4096, output_data=hidden_marker, weight_percent=2,
                  order=1, is_sample=False, is_hidden=True)
    large = dict(sample, input_data="abc" * 8192, order=2)
    extra = dict(sample, is_sample=False, input_data="abc", output_data="3", order=3)
    oversized = dict(extra, input_data="abc" * 8192, order=4)
    payload = {
        "id": str(uuid4()), "description": str(uuid4()),
        "samples": [sample, large, {"input_data": hidden_marker, "is_sample": True}],
        "test_cases": [sample, hidden, large, extra, oversized, *[dict(hidden, input_data="x") for _ in range(49)]],
    }
    provider = MCPToolProvider(server_url="http://example.invalid/mcp",
                               tool_policy={"task_scope": {"kind": "verify"}})

    async def call(*args):
        return SimpleNamespace(
            is_error=False,
            structured_content={"result": payload} if wire == "wrapped" else payload if wire == "object" else None,
            content=[SimpleNamespace(text=json.dumps(payload))] if wire == "text" else [],
        )

    monkeypatch.setattr(provider, "_call_tool", call)
    tool = provider._build_langchain_tool(SimpleNamespace(
        name="qjudge_coding_problems", description="coding", input_schema=None,
    ))
    result = await tool.ainvoke({"action": "get", "contest_id": str(uuid4()), "binding_id": str(uuid4())})
    assert result["id"] == payload["id"]
    assert result["description"] == payload["description"]
    assert hidden_marker not in json.dumps(result)
    assert "test_cases" not in result
    assert result["samples"][0]["input_data"] == sample["input_data"]
    assert result["samples"][1]["truncated"]
    assert result["samples"][1]["input_data_chars"] == len(large["input_data"])
    assert len(result["samples"][1]["input_data"]) < len(large["input_data"])
    summary = result["test_case_summary"]
    assert summary["count"] == len(payload["test_cases"])
    assert summary["omitted_details"] == summary["count"] - len(summary["details"]) > 0
    assert summary["details"][1]["input_data_chars"] == len(hidden["input_data"])
    assert summary["details"][3]["input_data"] == extra["input_data"]
    assert summary["details"][3]["output_data"] == extra["output_data"]
    assert "input_data" not in summary["details"][4] and "output_data" not in summary["details"][4]
    assert summary["hidden_count"] == sum(row["is_hidden"] for row in payload["test_cases"])
    assert summary["weight_percent_total"] == sum(row["weight_percent"] for row in payload["test_cases"])


async def test_verification_does_not_advertise_or_execute_coding_writes(monkeypatch):
    from unittest.mock import AsyncMock

    provider = MCPToolProvider(server_url="http://example.invalid/mcp",
                               tool_policy={"task_scope": {"kind": "verify"}})
    call = AsyncMock()
    monkeypatch.setattr(provider, "_call_tool", call)
    schema = {"type": "object", "properties": {"action": {"enum": ["get", "update"]}, "test_cases": {}}}
    tool = provider._build_langchain_tool(SimpleNamespace(
        name="qjudge_coding_problems", description="coding", input_schema=schema,
    ))
    assert tool.args_schema["properties"]["action"]["enum"] == ["get"]
    assert "test_cases" not in tool.args_schema["properties"]
    assert "test_cases" in schema["properties"]
    result = await tool.ainvoke({"action": "update", "contest_id": "c", "binding_id": "b"})
    assert result["error_code"] == "TOOL_ACTION_DENIED"
    call.assert_not_awaited()


@pytest.mark.parametrize(("scope", "action"), [(None, "get"), ("revise", "get"), (None, "create")])
async def test_verification_projection_does_not_change_other_coding_results(monkeypatch, scope, action):
    payload = {"test_cases": [{"input_data": "raw"}]}
    provider = MCPToolProvider(server_url="http://example.invalid/mcp",
                               tool_policy={"task_scope": {"kind": scope}} if scope else None)

    async def call(*args):
        return SimpleNamespace(is_error=False, structured_content=payload)

    monkeypatch.setattr(provider, "_call_tool", call)
    tool = provider._build_langchain_tool(SimpleNamespace(
        name="qjudge_coding_problems", description="coding", input_schema=None,
    ))
    assert await tool.ainvoke({"action": action}) == payload


def test_transport_error_takes_precedence_over_a_conflicting_payload():
    result = SimpleNamespace(is_error=True, structured_content={"is_error": False, "detail": "conflict"})
    assert _format_tool_result(result) == {"is_error": True, "detail": "conflict"}


def test_format_tool_result_empty_error_payload_has_fallback_message():
    result = SimpleNamespace(
        structured_content=None,
        content=[],
        is_error=True,
    )
    formatted = _format_tool_result(result)
    assert formatted["is_error"] is True
    assert formatted["content"] == "MCP tool failed with empty error message"


def test_format_image_result_preserves_mcp_wire_field_names():
    result = CallToolResult(content=[ImageContent(type="image", data="aW1hZ2U=", mime_type="image/png")])

    assert _format_tool_result(result) == [{
        "type": "image", "data": "aW1hZ2U=", "mimeType": "image/png",
    }]


def test_invoke_returns_structured_transport_error(monkeypatch):
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")
    tool_def = SimpleNamespace(
        name="qjudge_code_runner",
        description="run code",
        input_schema={"type": "object", "properties": {}},
    )

    async def _raise_transport_error(*args, **kwargs):
        raise RuntimeError("")

    monkeypatch.setattr(provider, "_call_tool", _raise_transport_error)

    tool = provider._build_langchain_tool(tool_def)
    result = asyncio.run(
        tool.ainvoke({"problem_id": "p-1", "language": "cpp", "code": "int main(){}"})
    )

    assert result["is_error"] is True
    assert result["detail"] == "MCP transport error in qjudge_code_runner"
    assert result["exception"].startswith("RuntimeError:")


def test_tool_policy_blocks_denied_qjudge_grading_action(monkeypatch):
    provider = MCPToolProvider(
        server_url="http://example.invalid/mcp",
        tool_policy={
            "qjudge_exam": "invalid",
            "qjudge_grading": {
                "deny_actions": ["list_answers", {"invalid": True}, "question_detail", "dashboard"],
            }
        },
    )
    tool_def = SimpleNamespace(
        name="qjudge_grading",
        description="grading",
        input_schema={"type": "object", "properties": {}},
    )

    async def _should_not_call(*args, **kwargs):
        raise AssertionError("denied tool action should not reach MCP")

    monkeypatch.setattr(provider, "_call_tool", _should_not_call)

    tool = provider._build_langchain_tool(tool_def)
    for action in ("list_answers", "question_detail", "dashboard"):
        result = asyncio.run(
            tool.ainvoke(
                {
                    "action": action,
                    "contest_id": "11111111-1111-1111-1111-111111111111",
                }
            )
        )

        assert result["is_error"] is True
        assert result["error_code"] == "TOOL_ACTION_DENIED"
        assert action in result["detail"]


class _AsyncContext:
    def __init__(self, value=None, error: Exception | None = None):
        self.value = value
        self.error = error
        self.closed = False

    async def __aenter__(self):
        if self.error is not None:
            raise self.error
        return self.value

    async def __aexit__(self, exc_type, exc, tb):
        self.closed = True


class _ProbeSession(_AsyncContext):
    def __init__(self, pages, initialize_error: Exception | None = None):
        super().__init__(self)
        self.pages = list(pages)
        self.initialize_error = initialize_error
        self.initialized = 0
        self.cursors = []

    async def initialize(self):
        self.initialized += 1
        if self.initialize_error is not None:
            raise self.initialize_error

    async def list_tools(self, *, params=None):
        self.cursors.append(params.cursor if params is not None else None)
        page = self.pages.pop(0)
        if isinstance(page, Exception):
            raise page
        return page


def _install_probe_transport(monkeypatch, session, *, connect_error=None):
    import infrastructure.mcp.provider as module

    transport = _AsyncContext(
        (object(), object()),
        error=connect_error,
    )
    monkeypatch.setattr(module, "streamable_http_client", lambda *a, **kw: transport)
    monkeypatch.setattr(module, "ClientSession", lambda *a, **kw: session)
    return transport


def test_probe_initializes_and_reads_every_tool_page(monkeypatch):
    session = _ProbeSession(
        [
            SimpleNamespace(
                tools=[
                    SimpleNamespace(
                        name="first", input_schema={"type": "object"}
                    )
                ],
                next_cursor="next-page",
            ),
            SimpleNamespace(
                tools=[
                    SimpleNamespace(
                        name="second", input_schema={"type": "object"}
                    )
                ],
                next_cursor=None,
            ),
        ]
    )
    transport = _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(
        server_url="http://example.invalid/mcp",
        authorization_header="Bearer mcp-token",
    )

    asyncio.run(provider.probe())

    assert session.initialized == 1
    assert session.cursors == [None, "next-page"]
    assert session.closed is True
    assert transport.closed is True


def test_probe_maps_connection_failure_to_unavailable(monkeypatch):
    session = _ProbeSession([])
    _install_probe_transport(
        monkeypatch,
        session,
        connect_error=ConnectionError("offline"),
    )
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpUnavailable) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_UNAVAILABLE"


def test_probe_maps_initialize_failure_to_protocol_error(monkeypatch):
    session = _ProbeSession([], initialize_error=RuntimeError("bad handshake"))
    _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpProtocolError) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_PROTOCOL_ERROR"


def test_probe_maps_initialize_timeout_to_unavailable(monkeypatch):
    session = _ProbeSession([], initialize_error=asyncio.TimeoutError())
    _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpUnavailable) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_UNAVAILABLE"


def test_probe_maps_malformed_tools_to_discovery_error(monkeypatch):
    session = _ProbeSession(
        [
            SimpleNamespace(
                tools=[SimpleNamespace(name="", input_schema=[])],
                next_cursor=None,
            )
        ]
    )
    _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpToolDiscoveryFailed) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_TOOL_DISCOVERY_FAILED"


def test_probe_rejects_repeated_pagination_cursor_and_closes(monkeypatch):
    repeated_page = SimpleNamespace(tools=[], next_cursor="same-cursor")
    session = _ProbeSession([repeated_page, repeated_page])
    transport = _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpToolDiscoveryFailed) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_TOOL_DISCOVERY_FAILED"
    assert session.cursors == [None, "same-cursor"]
    assert session.closed is True
    assert transport.closed is True


def test_probe_rejects_discovery_that_exceeds_page_bound(monkeypatch):
    import infrastructure.mcp.provider as module

    monkeypatch.setattr(module, "_MAX_TOOL_DISCOVERY_PAGES", 2)
    session = _ProbeSession(
        [
            SimpleNamespace(tools=[], next_cursor="page-2"),
            SimpleNamespace(tools=[], next_cursor="page-3"),
        ]
    )
    transport = _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpToolDiscoveryFailed) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_TOOL_DISCOVERY_FAILED"
    assert session.cursors == [None, "page-2"]
    assert session.closed is True
    assert transport.closed is True


def _http_status_error(status_code: int) -> httpx2.HTTPStatusError:
    request = httpx2.Request("POST", "http://example.invalid/mcp")
    response = httpx2.Response(status_code, request=request)
    return httpx2.HTTPStatusError(
        "delegated credential rejected",
        request=request,
        response=response,
    )


@pytest.mark.parametrize("status_code", [401, 403])
@pytest.mark.parametrize("boundary", ["connection", "initialize", "discovery"])
def test_probe_maps_http_auth_failures_at_each_boundary(
    monkeypatch,
    status_code,
    boundary,
):
    auth_error = _http_status_error(status_code)
    connect_error = auth_error if boundary == "connection" else None
    initialize_error = auth_error if boundary == "initialize" else None
    pages = (
        [auth_error]
        if boundary == "discovery"
        else [SimpleNamespace(tools=[], next_cursor=None)]
    )
    session = _ProbeSession(pages, initialize_error=initialize_error)
    transport = _install_probe_transport(
        monkeypatch,
        session,
        connect_error=connect_error,
    )
    provider = MCPToolProvider(server_url="http://example.invalid/mcp")

    with pytest.raises(McpAuthFailed) as raised:
        asyncio.run(provider.probe())

    assert raised.value.code == "MCP_AUTH_FAILED"
    if boundary != "connection":
        assert session.closed is True
        assert transport.closed is True


def _install_http_transport(monkeypatch, handler):
    """Keep the MCP protocol and HTTP client real; replace only the network."""
    import infrastructure.mcp.provider as module

    client_type = httpx2.AsyncClient
    clients = []

    def create_client(**kwargs):
        client = client_type(transport=httpx2.MockTransport(handler), **kwargs)
        clients.append(client)
        return client

    monkeypatch.setattr(module.httpx2, "AsyncClient", create_client)
    return clients


def _protocol_response(request, payload):
    if payload["method"] == "initialize":
        result = {
            "protocolVersion": "2025-11-25",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "test-mcp", "version": "1"},
        }
    elif payload["method"] == "tools/list":
        result = {"tools": []}
    else:
        return httpx2.Response(202)
    return httpx2.Response(200, json={"jsonrpc": "2.0", "id": payload["id"], "result": result})


def test_real_transport_preserves_authorization_and_closes_http_client(monkeypatch):
    requests = []

    def handler(request):
        requests.append(request)
        return _protocol_response(request, json.loads(request.content))

    clients = _install_http_transport(monkeypatch, handler)
    provider = MCPToolProvider(
        server_url="https://example.invalid/mcp",
        authorization_header="Bearer delegated-credential",
    )

    asyncio.run(provider.probe())

    assert requests
    assert all(request.headers["authorization"] == "Bearer delegated-credential" for request in requests)
    assert clients[0].timeout.connect == 30
    assert clients[0].timeout.read == 300
    assert clients[0].is_closed


@pytest.mark.parametrize("status_code", [401, 403])
@pytest.mark.parametrize("method", ["initialize", "tools/list"])
def test_real_transport_classifies_auth_rejection_before_sdk_discards_status(
    monkeypatch, status_code, method,
):
    def handler(request):
        payload = json.loads(request.content)
        if payload["method"] == method:
            return httpx2.Response(status_code, json={"error": "credential rejected"})
        return _protocol_response(request, payload)

    clients = _install_http_transport(monkeypatch, handler)
    provider = MCPToolProvider(server_url="https://example.invalid/mcp")

    with pytest.raises(McpAuthFailed):
        asyncio.run(provider.probe())

    assert clients[0].is_closed


async def test_concurrent_success_cannot_clear_another_requests_auth_rejection(monkeypatch):
    auth_body_started = asyncio.Event()
    release_auth_body = asyncio.Event()

    class PausedAuthBody(httpx2.AsyncByteStream):
        async def __aiter__(self):
            auth_body_started.set()
            await release_auth_body.wait()
            yield b'{"error":"credential rejected"}'

    def handler(request):
        payload = json.loads(request.content)
        if payload["method"] != "tools/call":
            return _protocol_response(request, payload)
        if payload["params"]["name"] == "rejected":
            return httpx2.Response(
                401, headers={"content-type": "application/json"}, stream=PausedAuthBody(),
            )
        return httpx2.Response(200, json={
            "jsonrpc": "2.0", "id": payload["id"],
            "result": {"content": [{"type": "text", "text": "completed"}]},
        })

    clients = _install_http_transport(monkeypatch, handler)
    provider = MCPToolProvider(server_url="https://example.invalid/mcp")

    async with provider:
        rejected = asyncio.create_task(provider._call_tool("rejected", {}))
        try:
            await asyncio.wait_for(auth_body_started.wait(), timeout=2)
            success = await provider._call_tool("accepted", {})
            assert success.content[0].text == "completed"
        finally:
            release_auth_body.set()
        with pytest.raises(httpx2.HTTPStatusError) as raised:
            await rejected
        assert raised.value.response.status_code == 401

    assert clients[0].is_closed


def test_reconnecting_clears_previous_connections_auth_rejection(monkeypatch):
    initializes = 0

    def handler(request):
        nonlocal initializes
        payload = json.loads(request.content)
        if payload["method"] == "initialize":
            initializes += 1
            if initializes == 1:
                return httpx2.Response(401, json={"error": "credential rejected"})
            return httpx2.Response(200, json={
                "jsonrpc": "2.0", "id": payload["id"],
                "error": {"code": -32603, "message": "Handshake failed"},
            })
        return _protocol_response(request, payload)

    clients = _install_http_transport(monkeypatch, handler)
    provider = MCPToolProvider(server_url="https://example.invalid/mcp")

    with pytest.raises(McpAuthFailed):
        asyncio.run(provider.probe())
    with pytest.raises(McpProtocolError):
        asyncio.run(provider.probe())

    assert initializes == 2
    assert all(client.is_closed for client in clients)


@pytest.mark.parametrize("boundary", ["initialize", "discovery"])
def test_probe_classifies_sdk_request_timeout_as_unavailable(monkeypatch, boundary):
    timeout = MCPError(REQUEST_TIMEOUT, "Request timed out")
    session = _ProbeSession(
        [timeout] if boundary == "discovery" else [],
        initialize_error=timeout if boundary == "initialize" else None,
    )
    _install_probe_transport(monkeypatch, session)
    provider = MCPToolProvider(server_url="https://example.invalid/mcp")

    with pytest.raises(McpUnavailable):
        asyncio.run(provider.probe())
