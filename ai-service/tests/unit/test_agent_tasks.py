"""Background task orchestration without DB, external tools or a model."""

import json
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.dependencies import current_bearer_token, current_principal
from api.routers.agent_session import get_agent_task_service
from api.schemas import CreateSessionRequest, StartRunRequest, UpdateSessionRequest
from application import agent_policy
from application.agent_tasks import AgentTask, AgentTaskService
from application.run_service import InvalidRunState
from application.session_service import SessionBusy, SessionNotFound
from domain.agent_access import AgentAccessDenied
from domain.models import Message, Principal, RunStatus, Session, SessionKind
from domain.ports import CredentialLeaseKey, McpAuthFailed, TraceContext
from domain.task_manifest import RUN_TASK_MANIFEST
from infrastructure.mcp.provider import MCPToolProvider
from main import create_app
from worker import runtime
from worker.tasks import _task_tools


@pytest.fixture
def setup(monkeypatch):
    monkeypatch.setenv("AI_AGENT_TEACHERS", "*")
    monkeypatch.setattr(agent_policy, "check_budget", AsyncMock())
    monkeypatch.setattr(agent_policy, "model_for", lambda kind: f"model-{kind}")
    owner = Principal("school", "teacher")
    parent = Session(uuid4(), owner, "Agent", {}, kind=SessionKind.AGENT)
    command = SimpleNamespace(session_id=parent.id, run_id=uuid4(),
                              session_kind=SessionKind.AGENT, execution_epoch=7)
    page = {"path": "/agent", "segments": [
        {"type": "contest", "label": "期中考", "ids": {"contest_id": "c1"}}
    ]}
    sessions = {parent.id: parent}
    tasks = {}
    messages = {}
    keys = {}
    order = []

    async def create(session):
        assert session.id not in sessions
        sessions[session.id] = session
        return session

    async def queued(sid, model, key):
        now = datetime.now(UTC)
        item = sessions[sid]
        t = item.context["agent_task"]
        task = AgentTask(sid, uuid4(), t["kind"], item.title, RunStatus.QUEUED, model,
                         now, now, t["page_context"])
        tasks[sid] = task
        keys[sid, key] = SimpleNamespace(id=task.run_id)
        return keys[sid, key]

    async def append(session, rid, instruction, metadata):
        messages[session.id] = [Message(session.id, 1, rid, "user", instruction, metadata)]

    read = AsyncMock(side_effect=lambda p, sid: sessions.get(sid) if p == owner else None)
    repo = SimpleNamespace(
        delegation_source=AsyncMock(return_value=(parent, page)),
        get_for_update=read, get_for_owner=read, create=create,
        agent_tasks=AsyncMock(side_effect=lambda p, session_id=None, **kw:
                              [tasks[session_id]] if session_id else list(tasks.values())),
    )
    unit = SimpleNamespace(
        session=object(), sessions=repo,
        runs=SimpleNamespace(create_queued=queued, get_by_idempotency_key=AsyncMock(
            side_effect=lambda sid, key: keys.get((sid, key)))),
        messages=SimpleNamespace(append_pair=append, list_page=AsyncMock(
            side_effect=lambda sid, **kw: messages[sid])),
    )

    @asynccontextmanager
    async def uow():
        yield unit
        order.append("commit")

    lease = CredentialLeaseKey("owner-lease")
    credentials = SimpleNamespace(key_for=Mock(return_value=lease), ensure_ready=AsyncMock(return_value=lease))
    dispatcher = SimpleNamespace(dispatch=AsyncMock(side_effect=lambda *args: order.append("dispatch")))
    service = AgentTaskService(uow, credentials, dispatcher)
    return SimpleNamespace(**locals())


def tool_map(s):
    return {t.name: t for t in _task_tools(s.service, s.command, s.lease.value, TraceContext())}


@pytest.mark.parametrize("body", [
    {"kind": "task"}, {"session_kind": "agent"},
    {"context": {"agent_task": {"parent_run_id": "fake"}}},
    {"context": {RUN_TASK_MANIFEST: {"task_type": "agent.grade"}}},
    {"context": {"task_manifest": {"task_type": "agent.revise"}}},
    {"context": {"task_manifest": {"tool_policy": {"task_scope": {"contest_id": "c1"}}}}},
])
def test_legacy_and_followup_requests_reject_forged_delegation(body):
    for request in (CreateSessionRequest, UpdateSessionRequest, StartRunRequest):
        with pytest.raises(ValidationError, match="delegate tasks|assigned by the server"):
            request.model_validate({**body, "message": "follow-up", "title": "original"})


async def test_delegated_work_is_durable_independent_and_idempotent(setup):
    s = setup
    tools = tool_map(s)
    delegate, recent = tools["delegate_work"], tools["list_agent_tasks"]
    args = {"kind": "generate", "instruction": "出兩題"}
    first = await delegate.ainvoke(args)
    assert s.order == ["commit", "dispatch"]
    assert await delegate.ainvoke(args) == first
    second = await delegate.ainvoke({"kind": "verify", "instruction": "檢查答案"})
    assert first["session_id"] != second["session_id"]
    assert await recent.ainvoke({}) == [{**first, "summary": ""}, {**second, "summary": ""}]
    assert s.dispatcher.dispatch.await_count == 2
    assert agent_policy.check_budget.await_count == 2
    s.repo.delegation_source.assert_awaited_with(s.parent.id, s.command.run_id, 7)
    assert s.parent.id not in s.messages
    for task in s.tasks.values():
        assert task.model_id == "model-" + task.kind
        session = s.sessions[task.session_id]
        assert session.kind == SessionKind.TASK
        assert session.context["agent_task"]["parent_run_id"] == str(s.command.run_id)
        assert s.messages[session.id][0].metadata["page_context"] == s.page
    s.command.session_kind = SessionKind.TASK
    assert _task_tools(s.service, s.command, s.lease.value, TraceContext()) == []
    with pytest.raises(SessionNotFound):
        await s.service.delegate(s.command, s.lease.value, TraceContext(), **args)


async def test_delegation_can_narrow_a_missing_exam_but_never_switch_selected_exam(setup):
    s = setup
    delegate = tool_map(s)["delegate_work"]
    args = {"kind": "verify", "instruction": "核對試卷", "contest_id": str(uuid4())}
    assert (await delegate.ainvoke(args))["is_error"]
    s.repo.delegation_source.return_value = (s.parent, None)
    assert (await delegate.ainvoke({**args, "contest_id": "unknown"}))["is_error"]
    assert not s.tasks
    first = await delegate.ainvoke(args)
    assert await delegate.ainvoke(args) == first
    second = await delegate.ainvoke({**args, "contest_id": str(uuid4())})
    assert first["session_id"] != second["session_id"]
    sid = next(iter(s.tasks))
    manifest = s.messages[sid][0].metadata[RUN_TASK_MANIFEST]
    scope = manifest["tool_policy"]["task_scope"]
    assert scope["contest_id"] == args["contest_id"]
    assert scope["direct_verify"] is True
    assert s.dispatcher.dispatch.await_count == 2


async def test_task_preview_hides_internal_brief_without_shortening_teacher_replies(setup):
    s = setup
    brief = "翻譯第 2 題\n目標考卷：期中考，contest_id=c1"
    task = await s.service.delegate(s.command, s.lease.value, TraceContext(), "translate", brief)
    sid = task.session_id
    assert task.title == "翻譯第 2 題"
    s.unit.runs.active_for_session = AsyncMock(return_value=None)
    reply = "換一個說法\n但保留程式碼"
    s.messages[sid].append(Message(sid, 3, uuid4(), "user", reply))
    detail = await s.service.detail(s.owner, sid)
    assert [m.content for m in detail.messages] == [task.title, reply]
    assert s.messages[sid][0].content == brief
    # Sessions created before short titles stored the whole brief on a single line.
    s.sessions[sid] = replace(s.sessions[sid], title=brief.replace("\n", " "))
    page = await s.service.messages_before(s.owner, sid, 5)
    assert [m.content for m in page] == [task.title, reply]


async def test_lease_and_access_are_checked_before_enqueue(setup, monkeypatch):
    s = setup
    with pytest.raises(McpAuthFailed):
        await s.service.delegate(s.command, "wrong", TraceContext(), "grade", "成績")
    monkeypatch.setenv("AI_AGENT_TEACHERS", "")
    with pytest.raises(AgentAccessDenied):
        await s.service.delegate(s.command, s.lease.value, TraceContext(), "grade", "成績")
    assert not s.tasks


@pytest.mark.parametrize("kind", ["generate", "revise", "translate", "grade", "analyze", "verify"])
async def test_manifest_guards_the_bound_exam_and_grades_on_execution(setup, kind):
    s = setup
    task = await s.service.delegate(s.command, s.lease.value, TraceContext(), kind, "期中考")
    policy = s.messages[task.session_id][0].metadata[RUN_TASK_MANIFEST]["tool_policy"]
    provider = MCPToolProvider(server_url="http://example.invalid/mcp", tool_policy=policy)

    def allowed(tool, action, **kwargs):
        return provider._policy_error(tool, {"action": action, "contest_id": "c1", **kwargs}) is None

    assert allowed("qjudge_exam", "get")
    assert not allowed("qjudge_exam", "delete")
    assert not allowed("qjudge_exam", "batch_create", mode="overwrite")
    assert allowed("qjudge_exam", "batch_create", mode="append") == (kind == "generate")
    assert allowed("qjudge_exam", "create") == (kind == "generate")
    assert allowed("qjudge_exam", "update") == (kind in {"revise", "translate"})
    assert not allowed("qjudge_exam", "update", contest_id="another")
    assert not allowed("qjudge_exam", "create", contest_id="another")
    assert not allowed("qjudge_contest_manager", "get_detail", contest_id="another")
    assert not allowed("qjudge_contest_manager", "update")
    grading = kind in {"grade", "analyze"}
    for action in ("list", "get", "send"):
        assert not allowed("qjudge_appeals", action)
    assert not allowed("qjudge_results", "gradebook")
    assert not allowed("qjudge_results", "get_submission")
    assert not allowed("qjudge_results", "standings", contest_id="another")
    assert allowed("qjudge_results", "standings") == grading
    assert allowed("qjudge_grading", "list_answers", projection="grading") == grading
    assert allowed("qjudge_grading", "question_detail") == grading
    assert not allowed("qjudge_grading", "list_answers", contest_id="another")
    for action in ("grade", "batch_grade", "ungrade"):
        assert not allowed("qjudge_grading", action)


@pytest.mark.parametrize("run_kind", ["chat", "resume"])
async def test_worker_uses_delegated_message_policy_for_start_and_resume(setup, monkeypatch, run_kind):
    s = setup
    task = await s.service.delegate(s.command, s.lease.value, TraceContext(), "grade", "期中考")
    message = s.messages[task.session_id][0]
    manifest = message.metadata[RUN_TASK_MANIFEST]
    assert manifest["task_type"] == "agent.grade"
    # Simulate storage only. Use the real worker claim and command builders.
    owner = SimpleNamespace(owner_issuer=s.owner.issuer, owner_subject=s.owner.subject,
                            kind="task", context={})
    run = SimpleNamespace(
        session_id=task.session_id, run_id=task.run_id, kind=run_kind, status="queued",
        model_id=task.model_id, execution_epoch=0, cancel_requested=False, started_at=None,
        error_code=None, error_message=None, last_sequence=0, input_tokens=0, output_tokens=0,
        pause_payload={"command": {"type": "approval", "decision": "approve"}},
    )
    row = SimpleNamespace(content=message.content, metadata_=message.metadata, ordinal=1)
    db = SimpleNamespace(
        scalar=AsyncMock(side_effect=[task.session_id, owner, run, None, None]),
        flush=AsyncMock(), execute=AsyncMock(return_value=SimpleNamespace(scalar_one_or_none=lambda: row)),
    )

    @asynccontextmanager
    async def begin():
        yield db

    monkeypatch.setattr(runtime, "_task_slot_available", AsyncMock(return_value=True))
    monkeypatch.setattr(runtime, "load_instructions", AsyncMock(return_value=""))
    store = runtime.SqlAlchemyWorkerRunStore(SimpleNamespace(begin=begin), s.dispatcher)
    claim = await store.claim_for_execution(task.run_id)
    command = runtime.WorkerRuntime._command_for(claim, "fake-token")
    assert command.session_kind == SessionKind.TASK
    assert command.tool_policy == manifest["tool_policy"]
    assert command.tool_policy["task_scope"]["contest_id"] == "c1"
    assert "grade" in command.tool_policy["qjudge_grading"]["deny_actions"]


@pytest.mark.parametrize("kind", ["grade", "analyze"])
async def test_task_grading_keeps_the_work_and_answer_reference_without_a_roster(setup, kind):
    s = setup
    task = await s.service.delegate(s.command, s.lease.value, TraceContext(), kind, "期中考")
    policy = s.messages[task.session_id][0].metadata[RUN_TASK_MANIFEST]["tool_policy"]
    provider = MCPToolProvider(server_url="http://example.invalid/mcp", tool_policy=policy)
    identity = {"username": "alice", "display_name": "Alice", "participant_id": 111,
                "email": "alice@example.test", "feedback": "Alice 你好"}
    work = {"exam_answer_id": "a1", "answer": {"text": "O(n)"}}
    detail = {"responses": [{**identity, **work}], "omitted_participants": [identity],
              "option_distribution": [{"label": "A", "count": 1, "participants": [identity]}]}

    async def invoke(tool_name, action, raw):
        provider._call_tool = AsyncMock(return_value=SimpleNamespace(
            structured_content=raw, content=[], is_error=False,
        ))
        tool = provider._build_langchain_tool(SimpleNamespace(
            name=tool_name, description="read", input_schema={"type": "object", "properties": {}},
        ))
        return await tool.ainvoke({"action": action, "contest_id": "c1"})

    student = {**identity, "user_id": 7, "anonymous_name": "cat"}
    assert await invoke("qjudge_results", "standings", {
        "standings": [{**student, "rank": 1, "total_score": 90}],
    }) == {"standings": [{"rank": 1, "total_score": 90}]}
    assert await invoke("qjudge_results", "list_submissions", {
        "items": [{**student, "problem_id": "p1", "status": "AC"}], "next_page": 2,
    }) == {"items": [{"problem_id": "p1", "status": "AC"}], "next_page": 2}
    result = await invoke("qjudge_grading", "question_detail", {"result": detail})
    assert result == {"responses": [work], "option_distribution": [{"label": "A", "count": 1}]}
    listed = await invoke("qjudge_grading", "list_answers", json.dumps({
        "items": [{**identity, "exam_answer_id": "a2", "answer_text": "n+1 alice@example.test"}],
    }))
    assert listed == {"items": [{"exam_answer_id": "a2", "answer_text": "n+1 [email]"}]}
    contest = await invoke("qjudge_contest_manager", "get_detail", {
        "id": "c1", "owner_username": "teacher", "assigned_student_ids": [111],
    })
    assert contest == {"id": "c1"}
    assert (await invoke("qjudge_grading", "list_answers", "alice@example.test"))["is_error"]


async def test_owner_and_retry_guard(setup):
    s = setup
    args = (s.command, s.lease.value, TraceContext(), "grade", "評分建議")
    task = await s.service.delegate(*args)
    sid = task.session_id
    policy = s.messages[sid][0].metadata[RUN_TASK_MANIFEST]["tool_policy"]
    assert "grade" in policy["qjudge_grading"]["deny_actions"]
    assert "update" in policy["qjudge_exam"]["deny_actions"]
    assert "update" in policy["qjudge_contest_manager"]["deny_actions"]
    assert await s.service.delegate(*args) == task
    s.repo.delegation_source.return_value = (s.parent, None)
    with pytest.raises(SessionBusy):
        await s.service.delegate(*args)
    with pytest.raises(SessionNotFound):
        await s.service.detail(Principal("other", "teacher"), sid)
    with pytest.raises(SessionNotFound):
        await s.service.detail(s.owner, s.parent.id)
    with pytest.raises(InvalidRunState):
        await s.service.retry(s.owner, sid, token="t", request_id="r")
    s.tasks[sid] = replace(task, status=RunStatus.FAILED)
    retry = await s.service.retry(s.owner, sid, token="t", request_id="r")
    assert retry.session_id == sid and retry.run_id != task.run_id
    assert s.messages[sid][0].metadata['retry_failed_task'] is True
    assert await s.service.retry(s.owner, sid, token="t", request_id="r") == retry
    assert s.dispatcher.dispatch.await_count == 2


async def test_task_api_is_read_only_except_for_retry_and_only_lists_delegated_work(setup):
    s = setup
    app = create_app()
    app.dependency_overrides[current_principal] = lambda: s.owner
    app.dependency_overrides[current_bearer_token] = lambda: "subject-token"
    app.dependency_overrides[get_agent_task_service] = lambda: s.service
    client = TestClient(app)
    route = "/v1/agent-session/tasks"
    body = dict(kind="translate", instruction="英譯", request_id="k", page_context=s.page)
    assert client.post(route, json=body).status_code == 405
    assert client.get(route).json() == {"tasks": []}
    delegate = tool_map(s)["delegate_work"]
    args = {"kind": "translate", "instruction": "英譯"}
    task = await delegate.ainvoke(args)
    [queued] = client.get(route).json()["tasks"]
    assert queued["session_id"] == task["session_id"]
    assert queued["status"] == "queued"
    assert queued["error_code"] is None
    assert queued["page_context"] == s.page
    assert client.get(f"{route}/{s.parent.id}").status_code == 404
    s.credentials.ensure_ready.assert_not_awaited()
    s.dispatcher.dispatch.assert_awaited_once()
    retry = f"{route}/{task['session_id']}/retry"
    assert client.post(retry, json=body).status_code == 422
    sid = next(iter(s.tasks))
    s.tasks[sid] = replace(s.tasks[sid], status=RunStatus.FAILED)
    retried = client.post(retry, json={"request_id": "retry"})
    assert retried.status_code == 202
    assert retried.json()["session_id"] == task["session_id"]
    s.credentials.ensure_ready.assert_awaited_once_with(s.owner, "subject-token")
