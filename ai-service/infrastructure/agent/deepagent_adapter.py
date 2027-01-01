"""DeepAgent runner — orchestrates LangGraph agent execution with streaming."""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from contextlib import (
    AbstractAsyncContextManager,
    aclosing,
    asynccontextmanager,
    nullcontext,
)
from contextvars import ContextVar
from dataclasses import dataclass, replace
from enum import StrEnum
from pathlib import Path
from typing import Any, AsyncGenerator, Protocol
from uuid import UUID

import httpx
from deepagents import FilesystemPermission, create_deep_agent
from deepagents.backends.composite import CompositeBackend
from deepagents.backends.filesystem import FilesystemBackend
from deepagents.backends.state import StateBackend
from deepagents.middleware import summarization as _summarization_module
from deepagents.middleware.subagents import GENERAL_PURPOSE_SUBAGENT, SubAgentMiddleware
from deepagents.middleware.summarization import SummarizationMiddleware
from langchain.agents.middleware import AgentMiddleware, ModelRetryMiddleware, TodoListMiddleware
from langchain_core.callbacks import AsyncCallbackHandler
from langchain_core.messages import trim_messages
from langchain_core.tracers.context import register_configure_hook
from langgraph.types import Command
from openai import APIError, APIStatusError

from application.artifacts import ArtifactService
from application import agent_policy
from domain.models import SessionKind
from infrastructure.agent.approval_policy import WRITE_ACTIONS
from infrastructure.agent.ask_user_tool import build_ask_user_tool
from infrastructure.agent.checkpoint_recovery_manager import CheckpointRecoveryManager
from infrastructure.agent.draft_progress import DraftProgress
from infrastructure.agent.event_adapter import (
    AgentMessageDelta,
    AwaitingApproval,
    AwaitingUserAnswer,
    RunCompleted,
    RunFailed,
    RunStarted,
    SubagentEventTracker,
    SummarizationEnded,
    SummarizationStarted,
    UsageReport,
    adapt_langgraph_event,
    to_sse_dict,
)
from infrastructure.agent.event_coalescer import coalesce_text_events
from infrastructure.agent.hitl_middleware import (
    ActionAwareHITLMiddleware,
    SubagentWriteGuardMiddleware,
)
from infrastructure.agent.interrupt_state_adapter import (
    extract_approval_payload,
    extract_interrupt_type,
    extract_question_payload,
    resume_target,
)
from infrastructure.agent.model_factory import (
    SUMMARIZATION_TRIGGER_FRACTION,
    ModelFactory,
)
from infrastructure.agent.next_turn_tool import build_suggest_next_actions_tool
from infrastructure.agent.recursion_failure_handler import RecursionFailureHandler
from infrastructure.agent.tool_error_middleware import ToolErrorFeedbackMiddleware
from infrastructure.agent.usage_accumulator import UsageAccumulator
from infrastructure.agent.workspace_tool import build_show_in_workspace_tool
from infrastructure.artifacts.tools import build_artifact_tools
from infrastructure.checkpoints.langgraph_store import LangGraphCheckpointStore
from infrastructure.mcp.provider import MCPToolProvider

logger = logging.getLogger(__name__)

_GRADING_PRINCIPLES_PATH = (
    Path(__file__).resolve().parents[2]
    / ".deepagents/skills/qjudge-exam-grading-sop/references/core-principles.md"
)
_GRADING_SOP_PATH = _GRADING_PRINCIPLES_PATH.parents[1] / "SKILL.md"
_WORKSPACE_GUIDE_PATH = Path(__file__).resolve().parents[2] / ".deepagents/WORKSPACE.md"

_MODEL_QUOTA_EXHAUSTED_MESSAGE = (
    "The selected AI model has no remaining provider quota. "
    "Select another model or contact an administrator."
)
_MODEL_STREAM_ERRORS = (httpx.ReadError, httpx.RemoteProtocolError)


class _ShownStreamInterrupted(httpx.ReadError):
    """A model stream broke after its text reached the teacher, so it is not replayed.

    Still a stream error everywhere else: it fails the run and a delegating task.
    """


class _VisibleOutputTracker(AsyncCallbackHandler):
    """Notice when a model call streams text or reasoning that becomes a delta event."""

    def __init__(self) -> None:
        self.shown = False

    async def on_llm_new_token(self, token: Any, *, chunk: Any = None, **kwargs: Any) -> None:
        message = getattr(chunk, "message", None)
        if message is not None and adapt_langgraph_event(
            {"event": "on_chat_model_stream", "data": {"chunk": message}}
        ):
            self.shown = True


_VISIBLE_OUTPUT: ContextVar[_VisibleOutputTracker | None] = ContextVar(
    "deepagent_visible_model_output", default=None,
)
register_configure_hook(_VISIBLE_OUTPUT, inheritable=False)


class _ModelStreamRetry(ModelRetryMiddleware):
    """Retry just the model response, never replay completed grading/tool writes.

    Only a stream that has shown nothing is retried: the first attempt's deltas are
    already delivered and stored, so a replay would repeat that text.
    """

    def __init__(self) -> None:
        super().__init__(
            max_retries=2, on_failure="error", initial_delay=1.0, backoff_factor=2.0,
            retry_on=lambda exc: isinstance(exc, _MODEL_STREAM_ERRORS)
            and not isinstance(exc, _ShownStreamInterrupted),
        )

    async def awrap_model_call(self, request: Any, handler: Any) -> Any:
        async def attempt(attempt_request: Any) -> Any:
            tracker = _VisibleOutputTracker()
            token = _VISIBLE_OUTPUT.set(tracker)
            try:
                return await handler(attempt_request)
            except _MODEL_STREAM_ERRORS as exc:
                if tracker.shown:
                    raise _ShownStreamInterrupted(str(exc)) from exc
                raise
            finally:
                _VISIBLE_OUTPUT.reset(token)

        return await super().awrap_model_call(request, attempt)


def _model_stream_retry() -> ModelRetryMiddleware:
    return _ModelStreamRetry()


def _provider_quota_exhausted(exc: Exception) -> bool:
    """Recognize billing responses from the model SDK, independent of prose."""
    if not isinstance(exc, APIError):
        return False
    # DeepSeek can return HTTP Payment Required with a generic error code.
    if isinstance(exc, APIStatusError) and exc.status_code == 402:
        return True
    # OpenAI also uses 429 for transient throttling. Check the explicit code
    # or type, whether the SDK has unwrapped the error envelope or not.
    body = exc.body
    error = body.get("error") if isinstance(body, Mapping) else None
    fields = (exc.code, exc.type)
    if isinstance(error, Mapping):
        fields += (error.get("code"), error.get("type"))
    return any(value in ("insufficient_quota", "insufficient_balance") for value in fields)


def _classify_agent_failure(exc: Exception) -> tuple[str, str]:
    """Convert safe-to-recognize upstream model failures into API contract errors."""
    if isinstance(exc, _MODEL_STREAM_ERRORS):
        return "MODEL_CONNECTION_ERROR", (
            "模型連線中斷。已完成的操作已保留，請稍後重試。"
        )
    if _provider_quota_exhausted(exc):
        return "MODEL_QUOTA_EXHAUSTED", _MODEL_QUOTA_EXHAUSTED_MESSAGE
    return "AGENT_ERROR", "Agent execution failed"


class AgentOperation(StrEnum):
    START = "start"
    RESUME = "resume"
    APPROVE = "approve"
    ANSWER = "answer"


@dataclass(frozen=True, slots=True)
class AgentCommand:
    run_id: UUID
    session_id: UUID
    operation: AgentOperation
    prompt: str | None
    model_id: str
    mcp_token: str
    approval: dict[str, Any] | None
    answer: str | None
    execution_epoch: int = 0
    tool_policy: dict[str, Any] | None = None
    session_kind: SessionKind = SessionKind.CHAT
    pause_payload: dict[str, Any] | None = None
    retry_failed_task: bool = False


class AgentRunner(Protocol):
    def execute(
        self,
        *,
        command: AgentCommand,
        tools: list[Any],
        configurable: dict[str, str],
    ) -> AsyncIterator[dict[str, Any]]: ...


class CheckpointIdentity(Protocol):
    def configurable(self, session_id: UUID) -> dict[str, str]: ...


class McpToolConnection(Protocol):
    def connect(
        self, mcp_token: str, *, tool_policy: dict[str, Any] | None = None
    ) -> AbstractAsyncContextManager[list[Any]]: ...


class McpToolConnectionProvider:
    """Bind an exchanged MCP access token to the MCP tool transport."""

    def __init__(self, *, server_url: str) -> None:
        self._server_url = server_url

    @asynccontextmanager
    async def connect(
        self, mcp_token: str, *, tool_policy: dict[str, Any] | None = None
    ) -> AsyncIterator[list[Any]]:
        authorization = (
            mcp_token if mcp_token.startswith("Bearer ") else f"Bearer {mcp_token}"
        )
        async with MCPToolProvider(
            server_url=self._server_url,
            authorization_header=authorization,
            tool_policy=tool_policy,
        ) as provider:
            yield list(await provider.load_tools())

_SUMMARIZATION_EVENT_QUEUE: ContextVar[asyncio.Queue | None] = ContextVar(
    "deepagent_summarization_event_queue",
    default=None,
)
# Unset for chat sessions, which keep the DeepAgents compaction settings.
_AGENT_TRIGGER_TOKENS: ContextVar[int | None] = ContextVar(
    "deepagent_agent_trigger_tokens",
    default=None,
)
_AGENT_SUMMARIZER: ContextVar[Any | None] = ContextVar(
    "deepagent_agent_summarizer",
    default=None,
)
_DELEGATION_TOOLS = frozenset({"delegate_work", "list_agent_tasks", "get_tasks"})
_AGENT_TRIGGER_CAP_TOKENS = 80_000
# DeepAgents' own share of the model limit to keep after compaction.
_KEEP_FRACTION = 0.10


def agent_trigger_tokens(max_input_tokens: int | None) -> int:
    """Tokens at which the persistent agent conversation is compacted."""
    if max_input_tokens is None:
        return _AGENT_TRIGGER_CAP_TOKENS
    return min(
        _AGENT_TRIGGER_CAP_TOKENS, int(max_input_tokens * SUMMARIZATION_TRIGGER_FRACTION)
    )


def _create_qjudge_backend() -> CompositeBackend:
    """Scratch/temp in agent state; skills + AGENTS.md read from mounted `/app/.deepagents/`.

    Pure `StateBackend` lists skills from empty in-memory `files` — SkillsMiddleware then
    shows no skills and `read_file` cannot see SKILL.md on disk. Route that tree to disk.
    """
    deepagents_fs = FilesystemBackend(
        root_dir="/app/.deepagents",
        virtual_mode=True,
    )
    return CompositeBackend(
        default=StateBackend(),
        routes={"/app/.deepagents/": deepagents_fs},
    )


# LangGraph recursion limit for a single run. A recursive budget covers each
# agent<->tool round trip plus middleware hops; test-case generation and
# multi-tool plans routinely burn 30-40 iterations, so keep headroom. Past
# scratch-space loops (write_file/read_file churn) used to hit 60 easily.
_AGENT_RECURSION_LIMIT = 100
_INTERRUPTION_SUMMARY_TIMEOUT_SECONDS = 10


class _DirectVerification(AgentMiddleware):
    """Replace the built-in task tool and its prompt only for scoped verification.

    DeepAgents auto-registers a general-purpose worker even for subagents=[].
    A per-run middleware replacement keeps other concurrent runs unchanged.
    """

    name = SubAgentMiddleware.__name__


def _fixed_size_chunks(text: str, size: int = 1_000) -> list[str]:
    return [text[start:start + size] for start in range(0, len(text), size)]


class _SafeSummarizationMiddleware(SummarizationMiddleware):
    """Compact conversations within QJudge's limits and tell the page about it.

    Both kinds of session emit SummarizationStarted / SummarizationEnded through
    the run's queue. Chat sessions keep the DeepAgents settings, made safe for
    models without a profile. The persistent agent conversation has its own
    trigger and share to keep; its earlier summary always reaches the next one
    and is never summarized alone.
    """

    _FALLBACK_TRIGGER_TOKENS = 170_000
    _SAFE_TRIGGER_FRACTION = SUMMARIZATION_TRIGGER_FRACTION
    _DEFAULT_SUMMARY_TRIM_TOKENS = 12_000

    def __init__(self, *args: Any, event_queue: asyncio.Queue | None = None, **kwargs: Any) -> None:
        agent_trigger = _AGENT_TRIGGER_TOKENS.get()
        self._agent_session = agent_trigger is not None
        if agent_trigger is not None:
            if (writer := _AGENT_SUMMARIZER.get()) is not None:
                kwargs["summarizer"] = writer
            kwargs["trigger"] = ("tokens", agent_trigger)
            # Scaled with the trigger: 10% of a 1M model is more than the whole
            # 80k trigger, so nothing would ever be old enough to compact.
            kwargs["keep"] = (
                "tokens",
                max(1, int(agent_trigger * _KEEP_FRACTION / SUMMARIZATION_TRIGGER_FRACTION)),
            )
            # LangChain's trim drops the earlier summary first and returns nothing
            # when no teacher message fits; _fit_summary_input replaces it.
            kwargs["trim_tokens_to_summarize"] = None
        else:
            self._normalize_summarization_config(args=args, kwargs=kwargs)
        super().__init__(*args, **kwargs)
        self._event_queue: asyncio.Queue | None = (
            event_queue if event_queue is not None else _SUMMARIZATION_EVENT_QUEUE.get()
        )

    @classmethod
    def _infer_model_max_input_tokens(cls, model: Any) -> int | None:
        max_input_hint = getattr(model, "_qjudge_max_input_tokens", None)
        if isinstance(max_input_hint, int) and max_input_hint > 0:
            return max_input_hint

        profile = getattr(model, "profile", None)
        if isinstance(profile, Mapping):
            max_input = profile.get("max_input_tokens")
            if isinstance(max_input, int) and max_input > 0:
                return max_input

        # Some integrations expose profile as an object instead of dict.
        max_input_obj = getattr(profile, "max_input_tokens", None)
        if isinstance(max_input_obj, int) and max_input_obj > 0:
            return max_input_obj

        return None

    @classmethod
    def _safe_trigger_from_max_tokens(cls, max_input_tokens: int) -> tuple[str, int]:
        safe_trigger = int(max_input_tokens * cls._SAFE_TRIGGER_FRACTION)
        if safe_trigger <= 0:
            safe_trigger = 1
        return ("tokens", safe_trigger)

    @classmethod
    def _normalize_summarization_config(cls, args: tuple[Any, ...], kwargs: dict[str, Any]) -> None:
        model = kwargs.get("model")
        if model is None and args:
            model = args[0]

        max_input_tokens = cls._infer_model_max_input_tokens(model)

        trigger = kwargs.get("trigger")
        # DeepAgents fallback trigger is 170k when model profile is missing.
        # This can exceed model input limits and prevent
        # summarization from firing before OpenAI returns 400.
        if (
            isinstance(trigger, tuple)
            and len(trigger) == 2
            and trigger[0] == "tokens"
            and isinstance(trigger[1], (int, float))
        ):
            trigger_tokens = int(trigger[1])
            if max_input_tokens is not None and (
                trigger_tokens == cls._FALLBACK_TRIGGER_TOKENS or trigger_tokens >= max_input_tokens
            ):
                safe_trigger = cls._safe_trigger_from_max_tokens(max_input_tokens)
                logger.warning(
                    "SummarizationMiddleware trigger adjusted from %s to %s for model max_input_tokens=%d",
                    trigger,
                    safe_trigger,
                    max_input_tokens,
                )
                kwargs["trigger"] = safe_trigger

        # Avoid oversized summarization requests; without trimming, the
        # summarization model call can fail before compaction is applied.
        if kwargs.get("trim_tokens_to_summarize") is None:
            model_trim_hint = getattr(model, "_qjudge_summarization_trim_tokens", None)
            if isinstance(model_trim_hint, int) and model_trim_hint > 0:
                kwargs["trim_tokens_to_summarize"] = model_trim_hint
            else:
                kwargs["trim_tokens_to_summarize"] = cls._DEFAULT_SUMMARY_TRIM_TOKENS

    def _determine_cutoff_index(self, messages: list[Any]) -> int:
        cutoff = super()._determine_cutoff_index(messages)
        # A tool-call group larger than what is kept moves the cutoff back to its
        # request. Rewriting the summary before it would lose detail and free nothing.
        if self._agent_session and cutoff == 1 and self._is_summary_message(messages[0]):
            return 0
        return cutoff

    def _fit_summary_input(self, messages: list[Any]) -> list[Any]:
        """Trim an agent conversation to what the model writing the summary can take.

        The earlier summary is all that is left of older compactions, so it stays
        and the oldest of the other messages go first.
        """
        if not self._agent_session:
            return messages
        writer = self._lc_helper._summary_chat_model
        max_input_tokens = self._infer_model_max_input_tokens(writer)
        limit = (
            _AGENT_TRIGGER_CAP_TOKENS if max_input_tokens is None
            else int(max_input_tokens * SUMMARIZATION_TRIGGER_FRACTION)
        )
        if self.token_counter(messages) <= limit:
            return messages
        split = 1 if self._is_summary_message(messages[0]) else 0
        earlier, rest = messages[:split], messages[split:]
        return [*earlier, *trim_messages(
            rest,
            max_tokens=max(0, limit - self.token_counter(earlier)),
            token_counter=self.token_counter,
            strategy="last",
            allow_partial=True,
            # Tool results are often one long JSON line, which the default
            # line-based splitter could only drop whole.
            text_splitter=_fixed_size_chunks,
        )]

    def _create_summary(self, messages_to_summarize: list[Any]) -> str:
        return super()._create_summary(self._fit_summary_input(messages_to_summarize))

    async def _acreate_summary(self, messages_to_summarize: list[Any]) -> str:
        return await super()._acreate_summary(self._fit_summary_input(messages_to_summarize))

    async def awrap_model_call(self, request: Any, handler: Any) -> Any:
        emitted_start = False
        # Mirror the parent's token-count check (read-only) to detect when
        # compaction will fire so we can emit a side-channel SSE event.
        try:
            # State keeps the full history after compaction. A long-lived agent
            # conversation must be measured without the part already summarized,
            # or every later model call would announce another compaction.
            messages = (self._get_effective_messages(request)
                        if self._agent_session
                        else list(request.messages))
            counted = ([request.system_message, *messages]
                       if request.system_message is not None
                       else messages)
            try:
                total_tokens = self.token_counter(counted, tools=request.tools)
            except TypeError:
                total_tokens = self.token_counter(counted)
            should = self._should_summarize(messages, total_tokens) and (
                not self._agent_session or self._determine_cutoff_index(messages) > 0
            )
            logger.debug(
                "SummarizationMiddleware: total_tokens=%d should_summarize=%s trigger=%s",
                total_tokens,
                should,
                getattr(self, "trigger", "?"),
            )
            if should:
                logger.info("SummarizationMiddleware: compaction triggered")
                if self._event_queue is not None:
                    await self._event_queue.put(to_sse_dict(SummarizationStarted()))
                    emitted_start = True
        except Exception as e:
            logger.warning("SummarizationMiddleware observability error: %s", e)

        try:
            return await super().awrap_model_call(request, handler)
        finally:
            if emitted_start and self._event_queue is not None:
                try:
                    await self._event_queue.put(to_sse_dict(SummarizationEnded()))
                except Exception as e:
                    logger.warning("SummarizationMiddleware: SummarizationEnded emit failed: %s", e)

# Force DeepAgent's default stack to use our safe summarization middleware.
#
# graph.py imports the *factory* `create_summarization_middleware`, not the
# class — so patching `deepagents.graph.SummarizationMiddleware` is inert.
# The factory body is `return SummarizationMiddleware(...)` where
# `SummarizationMiddleware` resolves against the `summarization` module's
# own scope. Patching THAT binding is what actually swaps the class.
_summarization_module.SummarizationMiddleware = _SafeSummarizationMiddleware


# Default system prompt for the TA agent（細節見 AGENTS.md 與 skills/*/SKILL.md）
_DEFAULT_SYSTEM_PROMPT = """你是 QJudge 的 AI 助教，對話對象是老師（出題者）。

回覆：繁體中文、簡短直接、條列優先；不用 emoji，不要客套開場。

原則：
- 先讀平台資料再回答，不臆測。
- 僅處理 QJudge 出題／測驗／批改相關任務；無關請求簡短拒絕並導回範圍。

執行細則不在此重複，請遵守：
- `/app/.deepagents/AGENTS.md`
- `/app/.deepagents/skills/qjudge-ta-protocol/SKILL.md`
- `/app/.deepagents/skills/qjudge-mcp-tool-operator/SKILL.md`
- `/app/.deepagents/skills/coding-problem-ta-skill/SKILL.md`
- `/app/.deepagents/skills/qjudge-exam-grading-sop/SKILL.md`（批改或改分前先讀；整批批改時已載入）

如工具錯誤或路由不確定，先呼叫：
`qjudge_browse(action="get_help", tool_name="<tool_name>")`
"""


class _DeepAgentRuntime:
    """Internal LangGraph implementation owned by :class:`DeepAgentAdapter`."""

    def __init__(
        self,
        skills_paths: list[str] | None = None,
        memory_paths: list[str] | None = None,
        checkpoint_store: LangGraphCheckpointStore | None = None,
    ) -> None:
        self._skills_paths = skills_paths or ["/app/.deepagents/skills/"]
        self._memory_paths = memory_paths or ["/app/.deepagents/AGENTS.md"]
        self._checkpoint_store = checkpoint_store or LangGraphCheckpointStore()
        self._checkpointer: Any | None = None
        self._recursion_handler = RecursionFailureHandler()

    async def setup(self) -> None:
        """Initialize the Postgres checkpointer using a connection pool.

        A pool (min=1, max=5) prevents the "another command is already in
        progress" OperationalError that occurs when multiple concurrent
        requests—or a CancelledError that leaves a connection dirty—all share
        a single psycopg AsyncConnection.
        """
        await self._checkpoint_store.setup()
        self._checkpointer = self._checkpoint_store.checkpointer
        logger.info("DeepAgent checkpointer initialized with connection pool.")

    async def shutdown(self) -> None:
        """Clean up resources."""
        await self._checkpoint_store.close()
        self._checkpointer = None
        logger.info("DeepAgent runner shut down.")

    async def delete_thread(self, thread_id: str) -> None:
        """Delete all checkpoint state for a thread (used to recover broken sessions)."""
        if self._checkpointer is None:
            raise RuntimeError("Checkpointer not initialized")
        await self._checkpointer.adelete_thread(thread_id)
        logger.info("Deleted LangGraph checkpoint for thread %s", thread_id)

    def _build_agent(
        self,
        model: Any,
        system_prompt: str | None,
        tools: list[Any],
        event_queue: asyncio.Queue | None = None,
        session_kind: SessionKind = SessionKind.CHAT,
        summarizer: Any | None = None,
        direct_verify: bool = False,
    ):
        """Build a DeepAgent with tools around an already-built chat model.

        create_deep_agent already injects the standard DeepAgents stack
        (Skills, Filesystem, Summarization, etc.). TodoList is opt-in. Append
        custom middleware that is not already included.
        """
        prompt = system_prompt or _DEFAULT_SYSTEM_PROMPT
        grading_instructions = ""
        tool_names = {getattr(tool, "name", None) for tool in tools}
        orchestrating = session_kind is SessionKind.AGENT and "delegate_work" in tool_names
        if orchestrating:
            # Student work belongs in the delegated grading/analysis conversation.
            student_tools = {"qjudge_results", "qjudge_grading", "qjudge_appeals"}
            tools = [tool for tool in tools if getattr(tool, "name", None) not in student_tools]
            tool_names -= student_tools
        # The SOP owns the text. Both model contexts receive it without a
        # discretionary skill read or a parent-written delegation summary. A tool
        # grading run follows the whole SOP; a teacher chat that can reach MCP
        # grading keeps only the core principles and reads the SOP when it grades.
        sources = (
            [_GRADING_SOP_PATH, _GRADING_PRINCIPLES_PATH] if "get_grading_unit" in tool_names
            else [_GRADING_PRINCIPLES_PATH] if "qjudge_grading" in tool_names
            else []
        )
        if sources:
            try:
                texts = [path.read_text(encoding="utf-8").strip() for path in sources]
            except (OSError, UnicodeError) as exc:
                raise RuntimeError("Grading SOP or core principles could not be loaded") from exc
            if not all(texts):
                raise RuntimeError("Grading SOP or core principles are empty")
            grading_instructions = "\n\n".join(texts)
            prompt = f"{prompt}\n\n{grading_instructions}"
        agent_trigger: int | None = None
        if session_kind in (SessionKind.AGENT, SessionKind.TASK):
            # Read here instead of through skills or memory, which chat sessions share.
            try:
                path = _WORKSPACE_GUIDE_PATH
                if orchestrating:
                    path = path.with_name("ORCHESTRATOR.md")
                guide = path.read_text(encoding="utf-8").strip()
            except (OSError, UnicodeError) as exc:
                raise RuntimeError("Workspace guide could not be loaded") from exc
            if not guide:
                raise RuntimeError("Workspace guide is empty")
            prompt = f"{prompt}\n\n{guide}"
            # MCP describes the eventual write. Only this workspace exposes the
            # pending call as a draft, so keep the shared tool definition intact.
            # The orchestrator exposes reads only. Keep the implementation
            # for resuming previously approved calls from older checkpoints.
            tools = [
                tool.model_copy(update={
                    "description": "Read one paper question. Use delegate_work for all drafts or edits.",
                    "args_schema": {
                        "type": "object",
                        "properties": {
                            "action": {"type": "string", "enum": ["get"]},
                            "contest_id": {"type": "string"},
                            "question_id": {"type": "string"},
                        },
                        "required": ["action", "contest_id", "question_id"],
                        "additionalProperties": False,
                    },
                }) if orchestrating and getattr(tool, "name", None) == "qjudge_exam" else
                tool.model_copy(update={"description": (
                    "Draft paper questions for teacher review in the workspace. "
                    "Use create for one draft or batch_create (mode=append) for several, "
                    "including previews that must not be saved yet. These calls pause "
                    "BEFORE execution. Only the teacher can apply the proposed changes. "
                    "For an update first read the target question using qjudge_exam(action=get), "
                    "then pass its updated_at timestamp as expected_revision in the update.\n\n"
                    + tool.description
                )})
                if getattr(tool, "name", None) == "qjudge_exam" else tool
                for tool in tools
            ]
            agent_trigger = agent_trigger_tokens(
                _SafeSummarizationMiddleware._infer_model_max_input_tokens(model)
            )
        # Only the foreground assistant has the authority to start another
        # session. This also prevents nested general-purpose agents from doing so.
        child_tools = [t for t in tools if getattr(t, "name", None) not in _DELEGATION_TOOLS]
        if session_kind is SessionKind.TASK:
            tools = child_tools
        skills = [p for p in self._skills_paths if p]
        memory = [p for p in self._memory_paths if p]

        for path in skills + memory:
            if not os.path.exists(path):
                logger.warning("DeepAgents path not found: %s", path)

        agent_kwargs: dict[str, Any] = {
            "model": model,
            "tools": tools,
            "system_prompt": prompt,
            "backend": _create_qjudge_backend(),
            "skills": skills,
            "memory": memory,
            # Skills and AGENTS.md are mounted content. The agent may read them,
            # but task output belongs in Artifact Service, never in the deployed
            # application's `.deepagents` tree.
            "permissions": [
                FilesystemPermission(
                    operations=["write"],
                    paths=["/app/.deepagents/**"],
                    mode="deny",
                )
            ],
            # Replaces the default general-purpose subagent: it inherits the tools but
            # not the approval middleware, so write actions are refused there.
            "subagents": [
                {
                    **GENERAL_PURPOSE_SUBAGENT,
                    "tools": child_tools,
                    "system_prompt": "\n\n".join(filter(None, [
                        GENERAL_PURPOSE_SUBAGENT["system_prompt"], grading_instructions,
                    ])),
                    "skills": skills,
                    "middleware": [
                        _model_stream_retry(),
                        ToolErrorFeedbackMiddleware(),
                        SubagentWriteGuardMiddleware(write_actions=WRITE_ACTIONS),
                    ],
                }
            ],
            "middleware": [
                TodoListMiddleware(),
                _model_stream_retry(),
                ToolErrorFeedbackMiddleware(),
                # Must be the last middleware: inspects the final tool_calls produced by
                # the model turn and pauses execution for human approval on write actions.
                ActionAwareHITLMiddleware(
                    write_actions=WRITE_ACTIONS,
                    allowed_decisions=["approve", "edit", "reject"],
                    guard_question_versions=session_kind is SessionKind.TASK,
                ),
            ],
            "checkpointer": self._checkpointer,
        }
        if session_kind is SessionKind.TASK and direct_verify:
            agent_kwargs["subagents"] = []
            agent_kwargs["middleware"].insert(0, _DirectVerification())
            agent_kwargs["system_prompt"] += (
                "\n\nVerify the assigned problems directly. Reuse each problem read. "
                "Report confirmed findings and any unchecked items separately. "
                "If the available data cannot resolve something, explain the limitation "
                "instead of repeating the same calls."
            )
        # Middleware reads these values during construction only.
        writer_token = _AGENT_SUMMARIZER.set(summarizer)
        queue_token = _SUMMARIZATION_EVENT_QUEUE.set(event_queue)
        trigger_token = _AGENT_TRIGGER_TOKENS.set(agent_trigger)
        try:
            agent = create_deep_agent(**agent_kwargs)
        finally:
            _AGENT_SUMMARIZER.reset(writer_token)
            _AGENT_TRIGGER_TOKENS.reset(trigger_token)
            _SUMMARIZATION_EVENT_QUEUE.reset(queue_token)
        return agent

    @staticmethod
    def _build_run_config(thread_id: str, run_id: str) -> dict[str, Any]:
        return {
            "configurable": {"thread_id": thread_id, "run_id": run_id},
            "metadata": {"thread_id": thread_id, "run_id": run_id},
            "recursion_limit": _AGENT_RECURSION_LIMIT,
        }

    async def execute(
        self,
        *,
        command: AgentCommand,
        tools: list[Any],
        configurable: dict[str, str],
    ) -> AsyncGenerator[dict[str, Any], None]:
        """Execute exactly one caller-owned run on its caller-owned session."""
        expected_configurable = {
            "thread_id": str(command.session_id),
            "run_id": str(command.run_id),
        }
        if configurable != expected_configurable:
            raise ValueError("Agent configurable IDs must match the domain command")

        operation = command.operation.value
        if operation == "start":
            if not command.prompt:
                raise ValueError("A start operation requires a prompt")
            agent_input: dict[str, Any] | Command = {
                # Keep the user message idempotent if history needs repair.
                "messages": [{"role": "user", "id": str(command.run_id), "content": command.prompt}]
            }
        elif operation in {"resume", "approve"}:
            resume = dict(command.approval or {})
            decision = resume.pop("decision", None)
            if decision is not None and "decisions" not in resume:
                resume["decisions"] = [{"type": decision}]
            agent_input = Command(resume=resume)
        elif operation == "answer":
            if command.answer is None:
                raise ValueError("An answer operation requires an answer")
            agent_input = Command(resume={"answer": command.answer})
        else:  # pragma: no cover - StrEnum exhaustiveness guard
            raise ValueError(f"Unsupported agent operation: {command.operation}")

        event_queue: asyncio.Queue = asyncio.Queue()
        # Resolving the model may probe a self-hosted endpoint; keep it off the loop.
        model = await asyncio.to_thread(ModelFactory.create_model, command.model_id)
        session_tools = [build_ask_user_tool(), build_suggest_next_actions_tool()]
        workspace = command.session_kind in (SessionKind.AGENT, SessionKind.TASK)
        summarizer = None
        if workspace:
            session_tools.append(build_show_in_workspace_tool())
            summary_id = await asyncio.to_thread(agent_policy.model_for, "summarize")
            if summary_id != command.model_id:
                summarizer = await asyncio.to_thread(ModelFactory.create_model, summary_id)
        scope = (command.tool_policy or {}).get("task_scope")
        agent = self._build_agent(
            model=model,
            # Existing tasks may be paused inside task -> ask_user. Use the
            # same tool graph from the manifest on every turn, including resume.
            direct_verify=(
                isinstance(scope, dict) and scope.get("kind") == "verify"
                and scope.get("direct_verify") is True
            ),
            system_prompt=None,
            tools=[*tools, *session_tools],
            event_queue=event_queue,
            session_kind=command.session_kind,
            summarizer=summarizer,
        )
        config = self._build_run_config(
            thread_id=str(command.session_id),
            run_id=str(command.run_id),
        )
        if workspace:
            config["metadata"]["workspace_agent"] = True
        async for event in self._stream_events(
            agent,
            agent_input,
            config,
            str(command.run_id),
            str(command.session_id),
            command.model_id,
            event_queue=event_queue,
            summary_model=(summarizer if summarizer is not None else model) if workspace else None,
            command=command,
        ):
            yield event

    # ------------------------------------------------------------------
    # Shared streaming loop
    # ------------------------------------------------------------------

    async def _stream_raw_events(
        self,
        *,
        agent: Any,
        agent_input: dict[str, Any] | Command,
        config: dict[str, Any],
        event_queue: asyncio.Queue | None,
        usage_accumulator: UsageAccumulator,
        command: AgentCommand | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        if isinstance(agent_input, Command):
            state = await agent.aget_state(config)
            target = resume_target(
                state, command.pause_payload if command else None, answering="answer" in agent_input.resume,
            )
            if target is None:
                # The checkpoint changed or a legacy pause is ambiguous.
                # Finalization re-presents the live pause without replaying a decision.
                return
            agent_input = Command(resume={target: agent_input.resume})
        elif command and command.retry_failed_task:
            # A resume may have failed before LangGraph consumed the interrupt.
            # Never overwrite this checkpoint by appending the original prompt.
            if (await agent.aget_state(config)).interrupts:
                return

        subagents = SubagentEventTracker()
        workspace = config.get("metadata", {}).get("workspace_agent")
        drafts = DraftProgress() if workspace else None
        async for event in agent.astream_events(
            agent_input,
            config=config,
            version="v2",
        ):
            # Drain side-channel events (e.g. summarization_started/ended) before
            # each LangGraph event so they arrive in roughly the right order.
            if event_queue is not None:
                while not event_queue.empty():
                    yield event_queue.get_nowait()

            if event.get("event") == "on_chat_model_end":
                # Save completed calls before a later tool or model can fail.
                # Reports replace the run totals, so always send cumulative usage.
                before = usage_accumulator.build_usage_report() if workspace else None
                usage_accumulator.ingest_langgraph_event(event)
                if workspace:
                    after = usage_accumulator.build_usage_report()
                    if after != before:
                        yield to_sse_dict(after)
            if drafts is not None and not subagents.is_nested(event):
                for progress in drafts.observe(event):
                    yield progress

            internal_events = subagents.annotate(
                event, adapt_langgraph_event(event) or []
            )
            for internal_event in internal_events:
                yield to_sse_dict(internal_event)

        # After the graph stream ends, any side-channel events (e.g. summarization_ended
        # queued in a middleware finally) must still be forwarded.
        if event_queue is not None:
            while not event_queue.empty():
                yield event_queue.get_nowait()

    async def _finalize_stream_events(
        self,
        *,
        agent: Any,
        config: dict[str, Any],
        run_id: str,
        thread_id: str,
        usage_event: UsageReport,
    ) -> AsyncGenerator[dict[str, Any], None]:
        # Check whether the agent paused for human approval.
        # LangGraph stores pending interrupts on StateSnapshot.interrupts
        # (tuple of Interrupt objects) after astream_events exhausts.
        state = await agent.aget_state(config)
        has_interrupt = bool(getattr(state, "interrupts", None))

        if has_interrupt:
            interrupt_type = extract_interrupt_type(state)

            if interrupt_type == "ask_user":
                question, options, input_type = extract_question_payload(state)
                if not question:
                    logger.error(
                        "Agent interrupt payload missing question for thread %s",
                        thread_id,
                    )
                    yield to_sse_dict(usage_event)
                    yield to_sse_dict(
                        RunFailed(
                            run_id=run_id,
                            error_code="INTERRUPT_PAYLOAD_INVALID",
                            message="Invalid question payload from agent interrupt",
                        )
                    )
                    return
                logger.info("Agent interrupted to ask user: %s", question[:80])
                yield to_sse_dict(usage_event)
                yield to_sse_dict(
                    AwaitingUserAnswer(
                        thread_id=thread_id,
                        question=question,
                        options=options,
                        input_type=input_type,
                        interrupt_id=getattr(state.interrupts[0], "id", None),
                    )
                )
                return

            # Default: approval interrupt
            action_requests, review_configs = extract_approval_payload(state)
            if not action_requests:
                logger.error(
                    "Agent interrupt payload missing action_requests for thread %s",
                    thread_id,
                )
                yield to_sse_dict(usage_event)
                yield to_sse_dict(
                    RunFailed(
                        run_id=run_id,
                        error_code="INTERRUPT_PAYLOAD_INVALID",
                        message="Invalid approval payload from agent interrupt",
                    )
                )
                return
            logger.info(
                "Agent interrupted for approval: %s",
                [r.get("name") for r in action_requests],
            )
            yield to_sse_dict(usage_event)
            yield to_sse_dict(
                AwaitingApproval(
                    thread_id=thread_id,
                    action_requests=action_requests,
                    review_configs=review_configs,
                    interrupt_id=getattr(state.interrupts[0], "id", None),
                )
            )
            return

        yield to_sse_dict(usage_event)
        yield to_sse_dict(RunCompleted(run_id=run_id))

    async def _build_recursion_failure_events(
        self,
        *,
        agent: Any,
        config: dict[str, Any],
        run_id: str,
        usage: UsageAccumulator,
        summary_model: Any | None,
    ) -> list[dict[str, Any]]:
        """Explain an interrupted run without marking unfinished work complete."""
        try:
            async with asyncio.timeout(_INTERRUPTION_SUMMARY_TIMEOUT_SECONDS):
                summary = await self._recursion_handler.summarize_interruption(
                    agent=agent, config=config, summary_model=summary_model, usage=usage,
                )
        except Exception as exc:
            logger.warning("Interruption summary unavailable: %s", type(exc).__name__)
            summary = self._recursion_handler.fallback_recursion_summary()
        if config.get("metadata", {}).get("workspace_agent"):
            terminal = RunFailed(
                run_id=run_id,
                error_code="AGENT_STEP_LIMIT",
                message="這一輪已達步驟上限，工作還沒完成。可以在原對話繼續。",
            )
        else:
            terminal = RunCompleted(run_id=run_id, next_turn_options=[
                {"label": "繼續任務", "message": "繼續任務"},
                {"label": "重新開始", "message": "請重新開始這個任務，用不同的方法試試"},
            ])
        return [
            to_sse_dict(AgentMessageDelta(content=summary)),
            to_sse_dict(usage.build_usage_report()),
            to_sse_dict(terminal),
        ]

    async def _stream_events(
        self,
        agent: Any,
        agent_input: dict[str, Any] | Command,
        config: dict[str, Any],
        run_id: str,
        thread_id: str,
        model_id: str,
        event_queue: asyncio.Queue | None = None,
        summary_model: Any | None = None,
        command: AgentCommand | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """Stream agent execution events as SSE-serialisable dicts.

        If the LLM rejects the checkpoint due to dangling tool_calls,
        automatically repairs the state and retries once.
        """
        yield to_sse_dict(RunStarted(run_id=run_id, thread_id=thread_id))

        usage_accumulator = UsageAccumulator()
        last_usage: dict[str, Any] | None = None
        recovery_manager = CheckpointRecoveryManager(
            checkpointer=self._checkpointer,
        )

        def _build_usage_event() -> UsageReport:
            return usage_accumulator.build_usage_report()

        try:
            try:
                async for sse_dict in recovery_manager.stream_with_recovery(
                    run_stream=lambda: self._stream_raw_events(
                        agent=agent,
                        agent_input=agent_input,
                        config=config,
                        event_queue=event_queue,
                        usage_accumulator=usage_accumulator,
                        command=command,
                    ),
                    agent=agent,
                    config=config,
                    thread_id=thread_id,
                    # Never replay a teacher's approval or answer.
                    passthrough_predicate=lambda error: isinstance(agent_input, Command)
                    or self._recursion_handler.is_graph_recursion_error(error),
                ):
                    if sse_dict.get("type") == "usage_report":
                        last_usage = sse_dict
                    yield sse_dict
            except Exception as exc:
                if self._recursion_handler.is_graph_recursion_error(exc):
                    handled_events = await self._build_recursion_failure_events(
                        agent=agent,
                        config=config,
                        run_id=run_id,
                        usage=usage_accumulator,
                        summary_model=summary_model,
                    )
                    for recursion_event in handled_events:
                        if recursion_event != last_usage:
                            yield recursion_event
                    return
                raise

            async for sse_dict in self._finalize_stream_events(
                agent=agent,
                config=config,
                run_id=run_id,
                thread_id=thread_id,
                usage_event=_build_usage_event(),
            ):
                if sse_dict == last_usage:
                    continue
                yield sse_dict

        except Exception as exc:
            logger.exception("DeepAgent execution failed: %s", exc)
            error_code, message = _classify_agent_failure(exc)
            yield to_sse_dict(
                RunFailed(
                    run_id=run_id,
                    error_code=error_code,
                    message=message,
                )
            )


class DeepAgentAdapter:
    """The sole public orchestration boundary for Worker agent execution."""

    def __init__(
        self,
        *,
        mcp_provider: McpToolConnection,
        artifact_service: ArtifactService,
        checkpoint_store: CheckpointIdentity,
        runner: AgentRunner | None = None,
        run_tools: Callable[[AgentCommand], Awaitable[list[Any]]] | None = None,
        finalize_run: Callable[[AgentCommand], Awaitable[None]] | None = None,
        skills_paths: list[str] | None = None,
        memory_paths: list[str] | None = None,
    ) -> None:
        self._run_tools = run_tools
        self._finalize_run = finalize_run
        self._mcp_provider = mcp_provider
        self._artifact_service = artifact_service
        self._checkpoint_store = checkpoint_store
        self._runner = runner or _DeepAgentRuntime(
            skills_paths=skills_paths,
            memory_paths=memory_paths,
            checkpoint_store=checkpoint_store,
        )

    async def setup(self) -> None:
        setup = getattr(self._runner, "setup", None)
        if setup is not None:
            await setup()

    async def shutdown(self) -> None:
        shutdown = getattr(self._runner, "shutdown", None)
        if shutdown is not None:
            await shutdown()

    async def execute(
        self, command: AgentCommand
    ) -> AsyncGenerator[dict[str, Any], None]:
        configurable = {
            **self._checkpoint_store.configurable(command.session_id),
            "run_id": str(command.run_id),
        }
        artifacts_only = (command.tool_policy or {}).get("allow_remote_tools") is False
        bound_tools = []
        if not artifacts_only and self._run_tools is not None:
            bound_tools = await self._run_tools(command)
        tool_grading = any(getattr(tool, "name", None) == "get_grading_unit" for tool in bound_tools)
        connection = nullcontext([]) if artifacts_only or tool_grading else self._mcp_provider.connect(
            command.mcp_token, tool_policy=command.tool_policy
        )
        async with connection as mcp_tools:
            tools = [*bound_tools] if tool_grading else [
                *mcp_tools,
                *build_artifact_tools(session_id=command.session_id, run_id=command.run_id,
                                      artifact_service=self._artifact_service),
                *bound_tools,
            ]
            model_command = command
            if tool_grading and command.operation == AgentOperation.START and command.prompt:
                # The units line scopes the bound tools; the model reads the teacher's words.
                visible = '\n'.join(line for line in command.prompt.splitlines()
                                    if not line.startswith('batch_units:'))
                model_command = replace(command, prompt=visible)
            raw_events = self._runner.execute(
                command=model_command,
                tools=tools,
                configurable=configurable,
            )
            exported = False
            try:
                async with aclosing(coalesce_text_events(raw_events)) as events:
                    async for raw_event in events:
                        # Grades may be written before a run fails, so both endings export.
                        if raw_event.get("type") in {"run_completed", "run_failed"}:
                            exported = True
                            if not await self._export_run(command):
                                yield {"type": "agent_message_delta", "run_id": str(command.run_id),
                                       "content": "\n\n批改檔案匯出失敗；已保存的草稿與正式成績不受影響。"}
                        yield {**raw_event, "run_id": str(command.run_id)}
            except (GeneratorExit, Exception):
                # The worker closes the stream after recording a cancellation, or records
                # the failure itself when the stream raised; export what was graded.
                if not exported:
                    await self._export_run(command)
                raise

    async def _export_run(self, command: AgentCommand) -> bool:
        """Export the run's grading files; a failure never changes how the run ended."""
        if self._finalize_run is None:
            return True
        try:
            await self._finalize_run(command)
        except Exception:
            logger.exception("Run %s artifact export failed", command.run_id)
            return False
        return True
