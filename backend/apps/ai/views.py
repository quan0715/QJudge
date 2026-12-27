"""Permission-preserving BFF for the autonomous AI Service."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Iterator
from typing import Any
from urllib.parse import urlencode

from asgiref.sync import sync_to_async
from django.http import StreamingHttpResponse
from rest_framework import generics, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.negotiation import DefaultContentNegotiation

from apps.users.permissions import IsTeacherOrAdmin

from .serializers import (
    AgentSessionMessagesSerializer,
    CreateSessionSerializer,
    ModelInfoSerializer,
    RenameSessionSerializer,
    RunAnswerSerializer,
    RunApprovalSerializer,
    StartRunSerializer,
    UpdateSessionSerializer,
)
from .services.ai_service_client import (
    AIServiceUnavailable,
    AIServiceUpstreamResponse,
    get_ai_service_client,
    safe_upstream_error,
    unavailable_error,
    upstream_error_status,
)


JsonMapper = Callable[[dict[str, Any]], object]
_STREAM_EXHAUSTED = object()


def _next_stream_chunk(chunks: Iterator[bytes]) -> bytes | object:
    return next(chunks, _STREAM_EXHAUSTED)


async def _as_async_sse_chunks(chunks: Iterator[bytes]) -> AsyncIterator[bytes]:
    """Bridge the synchronous HTTPX iterator one chunk at a time for ASGI.

    ``StreamingHttpResponse`` otherwise has to consume a synchronous iterator
    from an async Django request, which buffers the relay and loses token-level
    chat streaming. Keep the existing synchronous client boundary (including
    pre-header upstream error handling) but make the response body native async.
    """
    # Django gives each ASGI request its own thread-sensitive executor.
    # Cancelling the await cannot interrupt a sync read. Queue close behind
    # that read so it can never close a generator still executing next().
    iterator = iter(chunks)
    read = sync_to_async(_next_stream_chunk, thread_sensitive=True)
    try:
        while True:
            chunk = await read(iterator)
            if chunk is _STREAM_EXHAUSTED:
                return
            yield chunk
    finally:
        close = getattr(iterator, "close", None)
        if callable(close):
            await sync_to_async(close, thread_sensitive=True)()


def _invalid_response(request) -> Response:
    return Response(
        {
            "success": False,
            "error": {
                "code": "AI_SERVICE_INVALID_RESPONSE",
                "message": "AI Service returned an invalid response.",
                "retryable": True,
                "request_id": getattr(request, "request_id", "unknown"),
            },
        },
        status=status.HTTP_502_BAD_GATEWAY,
    )


def _proxy_json(
    request,
    *,
    method: str,
    path: str,
    json_body: object | None = None,
    mapper: JsonMapper | None = None,
) -> Response:
    try:
        upstream = get_ai_service_client().request(
            method, path, request.user, request, json_body
        )
    except AIServiceUnavailable:
        return Response(
            unavailable_error(request), status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    if upstream.status_code >= 400:
        return Response(
            safe_upstream_error(upstream, request),
            status=upstream_error_status(upstream),
        )
    if upstream.status_code == status.HTTP_204_NO_CONTENT:
        return Response(status=status.HTTP_204_NO_CONTENT)
    try:
        payload = upstream.json()
    except (ValueError, UnicodeDecodeError):
        return _invalid_response(request)
    if mapper is not None:
        try:
            payload = mapper(payload)
        except (KeyError, TypeError, ValueError):
            return _invalid_response(request)
    return Response(payload, status=upstream.status_code)


class SchemaAPIView(generics.GenericAPIView):
    serializer_class = serializers.Serializer


class SessionViewSet(viewsets.ViewSet):
    permission_classes = [IsTeacherOrAdmin]
    serializer_class = CreateSessionSerializer

    def list(self, request):
        return _proxy_json(
            request,
            method="GET",
            path="/v1/sessions",
        )

    def create(self, request):
        serializer = CreateSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _proxy_json(
            request,
            method="POST",
            path="/v1/sessions",
            json_body={"context": serializer.validated_data["context"]},
        )

    @action(detail=False, methods=["post"])
    def new_session(self, request):
        return self.create(request)

    def retrieve(self, request, pk=None):
        return _proxy_json(
            request,
            method="GET",
            path=f"/v1/sessions/{pk}",
        )

    def update(self, request, pk=None):
        update_data = dict(request.data)
        context = request.data.get("context")
        if "title" not in update_data and isinstance(context, dict):
            if context_title := context.get("title"):
                update_data["title"] = context_title
        serializer = UpdateSessionSerializer(data=update_data)
        serializer.is_valid(raise_exception=True)
        body = {
            key: value
            for key, value in serializer.validated_data.items()
            if key in {"title", "context", "context_mode"}
        }
        if "context" not in body:
            body.pop("context_mode", None)
        return _proxy_json(
            request,
            method="PATCH",
            path=f"/v1/sessions/{pk}",
            json_body=body,
        )

    partial_update = update

    @action(detail=True, methods=["post"])
    def rename(self, request, pk=None):
        serializer = RenameSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._rename(request, pk, serializer.validated_data["title"])

    def _rename(self, request, session_id, title: str):
        return _proxy_json(
            request,
            method="PATCH",
            path=f"/v1/sessions/{session_id}",
            json_body={"title": title},
        )

    @action(detail=True, methods=["get"])
    def context(self, request, pk=None):
        return _proxy_json(
            request,
            method="GET",
            path=f"/v1/sessions/{pk}",
            mapper=lambda data: {
                "session_id": str(data["session_id"]),
                "context": data.get("context") or {},
            },
        )

    def destroy(self, request, pk=None):
        return _proxy_json(
            request,
            method="DELETE",
            path=f"/v1/sessions/{pk}",
        )

    @action(detail=True, methods=["post"], url_path="runs")
    def runs(self, request, pk=None):
        serializer = StartRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        body = {
            "message": serializer.validated_data["content"],
            "model_id": serializer.validated_data.get("model_id"),
        }
        if "page_context" in serializer.validated_data:
            body["page_context"] = serializer.validated_data["page_context"]
        return _proxy_json(
            request,
            method="POST",
            path=f"/v1/sessions/{pk}/runs",
            json_body=body,
        )


class AgentSessionViewSet(viewsets.ViewSet):
    """The caller's single persistent agent conversation."""

    permission_classes = [IsTeacherOrAdmin]
    serializer_class = serializers.Serializer

    def create(self, request):
        return _proxy_json(request, method="POST", path="/v1/agent-session")

    @action(detail=False, methods=["get"])
    def access(self, request):
        return _proxy_json(request, method="GET", path="/v1/agent-session/access")

    @action(detail=False, methods=["get", "patch"])
    def preferences(self, request):
        return _proxy_json(
            request, method=request.method, path="/v1/agent-session/preferences",
            json_body=request.data if request.method == "PATCH" else None,
        )

    @action(detail=False, methods=["get"])
    def tasks(self, request):
        # Only the assistant can originate work, using the live parent turn.
        path = "/v1/agent-session/tasks"
        if "results_since" in request.query_params:
            path += "?" + urlencode({"results_since": request.query_params["results_since"]})
        return _proxy_json(request, method="GET", path=path)

    @action(detail=False, methods=["get"], url_path=r"tasks/(?P<task_id>[0-9a-fA-F-]{36})")
    def open_task(self, request, task_id=None):
        return _proxy_json(request, method="GET", path=f"/v1/agent-session/tasks/{task_id}")

    @action(detail=False, methods=["get"], url_path=r"tasks/(?P<task_id>[0-9a-fA-F-]{36})/messages")
    def task_messages(self, request, task_id=None):
        serializer = AgentSessionMessagesSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        before = serializer.validated_data["before"]
        return _proxy_json(
            request, method="GET", path=f"/v1/agent-session/tasks/{task_id}/messages?before={before}",
        )

    @action(detail=False, methods=["post"], url_path=r"tasks/(?P<task_id>[0-9a-fA-F-]{36})/retry")
    def retry_task(self, request, task_id=None):
        return _proxy_json(
            request, method="POST", path=f"/v1/agent-session/tasks/{task_id}/retry",
            json_body=request.data,
        )

    @action(detail=False, methods=["get"])
    def identity(self, request):
        return _proxy_json(request, method="GET", path="/v1/agent-session/identity")

    @action(detail=False, methods=["post"])
    def restart(self, request):
        return _proxy_json(
            request, method="POST", path="/v1/agent-session/restart",
            json_body=request.data if request.data else None,
        )

    @action(detail=False, methods=["get"])
    def messages(self, request):
        serializer = AgentSessionMessagesSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        before = serializer.validated_data["before"]
        return _proxy_json(
            request,
            method="GET",
            path=f"/v1/agent-session/messages?before={before}",
        )


class _StreamNegotiation(DefaultContentNegotiation):
    """The success body bypasses DRF rendering. Keep JSON for pre-stream errors."""

    def select_renderer(self, request, renderers, format_suffix=None):
        if "text/event-stream" in self.get_accept_list(request):
            return renderers[0], renderers[0].media_type
        return super().select_renderer(request, renderers, format_suffix)


class ChatRunViewSet(viewsets.ViewSet):
    permission_classes = [IsTeacherOrAdmin]
    serializer_class = serializers.Serializer

    def list(self, request):
        return _proxy_json(
            request,
            method="GET",
            path="/v1/runs?status=active",
        )

    def retrieve(self, request, pk=None):
        return _proxy_json(
            request,
            method="GET",
            path=f"/v1/runs/{pk}",
        )

    @action(detail=True, methods=["get"], content_negotiation_class=_StreamNegotiation)
    def events(self, request, pk=None):
        query = {}
        if "after" in request.query_params:
            query["after"] = request.query_params["after"]
        try:
            chunks = get_ai_service_client().stream(
                f"/v1/runs/{pk}/events",
                request.user,
                request,
                query,
            )
        except AIServiceUnavailable:
            return Response(
                unavailable_error(request), status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        except AIServiceUpstreamResponse as exc:
            return Response(
                safe_upstream_error(exc.response, request),
                status=upstream_error_status(exc.response),
            )
        response = StreamingHttpResponse(
            _as_async_sse_chunks(chunks), content_type="text/event-stream"
        )
        response["Cache-Control"] = "no-cache, no-transform"
        response["X-Accel-Buffering"] = "no"
        return response

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        return _proxy_json(
            request,
            method="POST",
            path=f"/v1/runs/{pk}/cancel",
            json_body={},
        )

    @action(detail=True, methods=["post"])
    def approval(self, request, pk=None):
        serializer = RunApprovalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _proxy_json(
            request,
            method="POST",
            path=f"/v1/runs/{pk}/approve",
            json_body=dict(serializer.validated_data),
        )

    @action(detail=True, methods=["post"])
    def answer(self, request, pk=None):
        serializer = RunAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _proxy_json(
            request,
            method="POST",
            path=f"/v1/runs/{pk}/answer",
            json_body=serializer.validated_data,
        )


class ModelListView(SchemaAPIView):
    permission_classes = [IsTeacherOrAdmin]
    serializer_class = ModelInfoSerializer

    def get(self, request):
        return _proxy_json(request, method="GET", path="/v1/models")
