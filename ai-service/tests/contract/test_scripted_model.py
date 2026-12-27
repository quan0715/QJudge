"""The scripted model of the agent workspace E2E run, driven by the real agent.

The agent graph, the model client and the tool schemas are the real ones. Only
QJudge behind the MCP tools is replaced, by an exam kept in memory.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
import jsonschema
import pytest
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from domain.models import SessionKind
from infrastructure.agent.ask_user_tool import build_ask_user_tool
from infrastructure.agent.deepagent_adapter import DeepAgentAdapter
from infrastructure.agent.provider_adapters import HistoryCompatibleChatOpenAI
from infrastructure.agent.workspace_tool import build_show_in_workspace_tool
from tests.fakes import scripted_model

MCP_SERVER = Path(__file__).resolve().parents[3] / "mcp-server"
MCP_TOOLS = ("qjudge_browse", "qjudge_contest_manager", "qjudge_exam")
# In a process of its own: both services have a module named `config`.
LIST_TOOLS = """
import asyncio, json, server
tools = asyncio.run(server.mcp.list_tools())
print(json.dumps({tool.name: tool.input_schema for tool in tools}))
"""

pytestmark = pytest.mark.skipif(
    not MCP_SERVER.is_dir(), reason="needs the MCP server source of the full checkout"
)


@pytest.fixture(scope="module")
def mcp_schemas() -> dict[str, Any]:
    listed = subprocess.run(
        [sys.executable, "-B", "-c", LIST_TOOLS],
        cwd=MCP_SERVER, capture_output=True, text=True, timeout=60,
    )
    assert listed.returncode == 0, listed.stderr
    return json.loads(listed.stdout.splitlines()[-1])


class QJudge:
    """Answers the MCP tools from memory, as JSON text like the real server."""

    def __init__(self) -> None:
        self.exams: dict[str, dict[str, Any]] = {}
        self.log: list[tuple[str, dict[str, Any]]] = []

    def add_exam(self, name: str, contest_type: str = "paper_exam", questions: int = 3) -> list[str]:
        ids = [str(uuid4()) for _ in range(questions)]
        self.exams[str(uuid4())] = {
            "name": name,
            "contest_type": contest_type,
            "questions": {
                id_: {"id": id_, "prompt": f"題目 {number}", "score": 50, "explanation": "",
                      "updated_at": f"2026-01-01T00:00:{number:02d}Z"}
                for number, id_ in enumerate(ids, start=1)
            },
        }
        return ids

    def question(self, question_id: str) -> dict[str, Any]:
        return next(
            exam["questions"][question_id]
            for exam in self.exams.values() if question_id in exam["questions"]
        )

    def contest_of(self, question_id: str) -> str:
        return next(id_ for id_, exam in self.exams.items() if question_id in exam["questions"])

    def _answer(self, name: str, args: dict[str, Any]) -> Any:
        if name == "qjudge_browse":
            rows = [
                {"contest_id": id_, "name": exam["name"], "contest_type": exam["contest_type"]}
                for id_, exam in self.exams.items() if args["search"] in exam["name"]
            ]
            return {"count": len(rows), "items": rows}
        questions = self.exams[args["contest_id"]]["questions"]
        if name == "qjudge_contest_manager":
            return {"count": len(questions), "items": list(questions.values())}
        if args["action"] == "create":
            question_id = str(uuid4())
            questions[question_id] = {"id": question_id, **args}
            return questions[question_id]
        question = questions[args["question_id"]]
        if args["action"] == "update":
            question.update({
                key: value for key, value in args.items()
                if key not in {"action", "contest_id", "question_id", "expected_revision"}
            })
        return question

    def exam_calls(self, action: str) -> list[dict[str, Any]]:
        return [
            args for name, args in self.log
            if name == "qjudge_exam" and args["action"] == action
        ]

    @property
    def writes(self) -> list[dict[str, Any]]:
        return [
            args for name, args in self.log
            if name == "qjudge_exam" and args["action"] in {"create", "update"}
        ]

    def tools(self, schemas: dict[str, Any]) -> list[StructuredTool]:
        def build(name: str) -> StructuredTool:
            async def call(**args: Any) -> str:
                self.log.append((name, args))
                return json.dumps(self._answer(name, args), ensure_ascii=False)

            return StructuredTool(
                name=name, description=name, args_schema=schemas[name], coroutine=call
            )

        return [build(name) for name in MCP_TOOLS]


class Teacher:
    """One persistent conversation with the agent."""

    def __init__(self, qjudge: QJudge, schemas: dict[str, Any], *,
                 kind=SessionKind.AGENT, tools=()) -> None:
        self.requests: list[dict[str, Any]] = []
        model = HistoryCompatibleChatOpenAI(
            model="scripted", api_key="EMPTY", base_url="http://scripted-model/v1",
            streaming=True, max_retries=0,
            http_async_client=httpx.AsyncClient(
                transport=httpx.ASGITransport(app=scripted_model.app),
                event_hooks={"request": [self._keep_request]},
            ),
        )
        runtime = DeepAgentAdapter(
            mcp_provider=object(), artifact_service=object(), checkpoint_store=object(),
            skills_paths=[], memory_paths=[],
        )._runner
        runtime._checkpointer = InMemorySaver()
        self._agent = runtime._build_agent(
            model=model,
            system_prompt=None,
            tools=[*qjudge.tools(schemas), build_ask_user_tool(), build_show_in_workspace_tool(), *tools],
            session_kind=kind,
        )
        self._config = {"configurable": {"thread_id": "teacher"}}

    async def _keep_request(self, request: httpx.Request) -> None:
        self.requests.append(json.loads(await request.aread()))

    async def _run(self, given: Any) -> dict[str, Any]:
        self._state = await self._agent.ainvoke(given, config=self._config)
        self._check_calls()
        return self._state

    async def say(self, text: str) -> dict[str, Any]:
        return await self._run({"messages": [{"role": "user", "content": text}]})

    async def decide(self, *decisions: dict[str, Any]) -> dict[str, Any]:
        return await self._run(Command(resume={"decisions": list(decisions)}))

    async def answer(self, text: str) -> dict[str, Any]:
        return await self._run(Command(resume={"answer": text}))

    def _calls(self) -> list[dict[str, Any]]:
        return [
            call for message in self._state["messages"]
            for call in getattr(message, "tool_calls", None) or []
        ]

    def _check_calls(self) -> None:
        """Every call fits the schema that was sent to the model with the request."""
        offered = {
            tool["function"]["name"]: tool["function"]["parameters"]
            for tool in self.requests[-1]["tools"]
        }
        for call in self._calls():
            schema = offered[call["name"]]
            jsonschema.validate(call["args"], schema)
            # The schemas allow unknown arguments, which would only be ignored.
            assert set(call["args"]) <= set(schema["properties"]), call

    @property
    def proposed(self) -> list[dict[str, Any]]:
        """The tool calls that wait for a decision."""
        [pause] = self._state["__interrupt__"]
        return [request["args"] for request in pause.value["action_requests"]]

    @property
    def question(self) -> dict[str, Any]:
        [pause] = self._state["__interrupt__"]
        return pause.value

    def completed_reply(self) -> str:
        """A finished turn has a visible assistant answer and no pending action."""
        assert "__interrupt__" not in self._state
        last = self._state["messages"][-1]
        assert last.type == "ai" and not last.tool_calls
        assert isinstance(last.content, str) and last.content.strip()
        return last.content

    def shown(self) -> list[dict[str, Any]]:
        return [call["args"] for call in self._calls() if call["name"] == "show_in_workspace"]


@pytest.fixture
def qjudge() -> QJudge:
    return QJudge()


@pytest.fixture
def teacher(qjudge: QJudge, mcp_schemas: dict[str, Any]) -> Teacher:
    return Teacher(qjudge, mcp_schemas, kind=SessionKind.TASK)


APPROVE = {"type": "approve"}
REJECT = {"type": "reject"}


def comment(text: str) -> dict[str, Any]:
    return {"type": "reject", "message": text}


@pytest.fixture
def main_chat(qjudge, mcp_schemas):
    delegated = []

    async def delegate_work(kind: str, instruction: str):
        """Queue teacher work without executing it here."""
        delegated.append((kind, instruction))
        return {"session_id": str(uuid4())}

    tool = StructuredTool.from_function(coroutine=delegate_work)
    return Teacher(qjudge, mcp_schemas, tools=[tool]), delegated


@pytest.mark.parametrize(("request_text", "kind", "action"), [
    ("出一題「期中考」", "generate", "create"),
    ("修改「期中考」第 2 題", "revise", "update"),
])
async def test_main_chat_continues_while_task_waits_for_approval(
    qjudge, main_chat, teacher, request_text, kind, action,
):
    ids = qjudge.add_exam("期中考")
    second = ids[1]
    contest_id = qjudge.contest_of(second)
    main, delegated = main_chat
    await main.say(request_text)
    main.completed_reply()
    assert delegated == [(kind, request_text)]
    assert not qjudge.log

    await teacher.say(delegated[0][1])
    [proposal] = teacher.proposed
    assert proposal["action"] == action
    assert proposal["contest_id"] == contest_id
    assert proposal["prompt"].strip()
    if action == "update":
        [read] = qjudge.exam_calls("get")
        assert read["question_id"] == proposal["question_id"] == second
        assert proposal["expected_revision"] == qjudge.question(second)["updated_at"]
    else:
        assert proposal["correct_answer"].strip()

    await main.say("謝謝")
    main.completed_reply()
    assert len(delegated) == 1
    assert not qjudge.writes

    await teacher.decide(APPROVE)
    teacher.completed_reply()
    assert qjudge.writes == [proposal]
    questions = qjudge.exams[contest_id]["questions"]
    if action == "create":
        [target] = set(questions) - set(ids)
    else:
        target = second
    assert questions[target]["prompt"] == proposal["prompt"]
    assert questions[target]["score"] == proposal["score"]


@pytest.mark.parametrize(("request_text", "kind"), [
    ("修改「期中考」第 1 到 3 題", "revise"),
    ("檢查「期中考」", "verify"),
])
async def test_natural_teacher_request_uses_delegation_when_available(qjudge, main_chat, request_text, kind):
    main, delegated = main_chat
    await main.say(request_text)
    main.completed_reply()
    assert delegated == [(kind, request_text)]
    assert not qjudge.log


async def test_check_reports_findings_on_two_questions(qjudge, teacher):
    _, second, third = qjudge.add_exam("期中考")

    await teacher.say("檢查「期中考」")

    [shown] = teacher.shown()
    assert shown["contest_id"] == qjudge.contest_of(second)
    findings = shown["findings"]
    assert len(findings) == 2
    assert {(item["question_id"], item["field"]) for item in findings} == {
        (second, "score"), (third, "options"),
    }
    assert all(item["message"].strip() for item in findings)
    assert not qjudge.writes
    teacher.completed_reply()


async def test_teacher_can_keep_only_the_score_change(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")
    original = qjudge.question(second).copy()
    contest_id = qjudge.contest_of(second)

    await teacher.say("修改「期中考」第 2 題")

    [proposal] = teacher.proposed
    [read] = qjudge.exam_calls("get")
    assert read["contest_id"] == proposal["contest_id"] == contest_id
    assert read["question_id"] == proposal["question_id"] == second
    assert proposal["action"] == "update"
    assert proposal["expected_revision"] == original["updated_at"]
    assert proposal["score"] != original["score"]
    assert proposal["prompt"].strip() and proposal["prompt"] != original["prompt"]
    assert not qjudge.writes

    edited = {key: value for key, value in proposal.items() if key != "prompt"}
    edited["score"] = proposal["score"] + 2
    await teacher.decide({
        "type": "edit",
        "edited_action": {"name": "qjudge_exam", "args": edited},
    })

    teacher.completed_reply()
    assert qjudge.writes == [edited]
    assert qjudge.question(second) == {**original, "score": edited["score"]}


async def test_three_questions_are_changed_in_one_pause(qjudge, teacher):
    ids = qjudge.add_exam("期中考")
    original = {id_: qjudge.question(id_).copy() for id_ in ids}
    await teacher.say("修改「期中考」第 1 到 3 題")

    proposals = teacher.proposed
    assert len(proposals) == len(ids)
    assert {args["question_id"] for args in proposals} == set(ids)
    assert not qjudge.writes
    for args in proposals:
        stored = original[args["question_id"]]
        assert args["score"] != stored["score"]
        assert args["expected_revision"] == stored["updated_at"]

    declined = ids[1]
    await teacher.decide(*(REJECT if args["question_id"] == declined else APPROVE for args in proposals))

    teacher.completed_reply()
    assert len(qjudge.writes) == 2
    assert qjudge.question(declined) == original[declined]
    for args in proposals:
        if args["question_id"] != declined:
            assert args in qjudge.writes
            assert qjudge.question(args["question_id"])["score"] == args["score"]


async def test_a_comment_brings_another_proposal_from_what_is_stored_now(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")
    await teacher.say("修改「期中考」第 2 題")
    [first] = teacher.proposed
    qjudge.question(second).update(prompt=uuid4().hex, updated_at="2026-01-02T00:00:00Z")
    current = qjudge.question(second).copy()
    log_offset = len(qjudge.log)

    await teacher.decide(comment("配分再低一點"))

    [proposal] = teacher.proposed
    assert any(
        name == "qjudge_exam" and args["action"] == "get" and args["question_id"] == second
        for name, args in qjudge.log[log_offset:]
    )
    assert proposal["question_id"] == second
    assert proposal["expected_revision"] == current["updated_at"]
    assert proposal["score"] < first["score"]
    assert current["prompt"] in proposal["prompt"]
    assert not qjudge.writes
    assert qjudge.question(second) == current

    await teacher.decide(APPROVE)

    teacher.completed_reply()
    assert qjudge.writes == [proposal]
    assert qjudge.question(second)["score"] == proposal["score"]
    assert qjudge.question(second)["prompt"] == proposal["prompt"]


async def test_only_the_commented_question_is_proposed_again(qjudge, teacher):
    approved, revise, declined = qjudge.add_exam("期中考")
    original = qjudge.question(declined).copy()
    await teacher.say("修改「期中考」第 1 到 3 題")
    proposals = teacher.proposed
    by_id = {args["question_id"]: args for args in proposals}
    decisions = {approved: APPROVE, revise: comment("太高"), declined: REJECT}
    await teacher.decide(*(decisions[args["question_id"]] for args in proposals))

    assert qjudge.writes == [by_id[approved]]
    [revised] = teacher.proposed
    assert revised["question_id"] == revise
    assert revised["score"] < by_id[revise]["score"]
    await teacher.decide(APPROVE)
    teacher.completed_reply()
    assert qjudge.writes == [by_id[approved], revised]
    assert qjudge.question(approved)["score"] == by_id[approved]["score"]
    assert qjudge.question(revise)["score"] == revised["score"]
    assert qjudge.question(declined) == original


@pytest.mark.parametrize("request_text", ["修改「期中考」第 2 題", "出一題「期中考」"])
async def test_a_plain_rejection_ends_without_writing(qjudge, teacher, request_text):
    ids = qjudge.add_exam("期中考")
    questions = qjudge.exams[qjudge.contest_of(ids[0])]["questions"]
    original = {id_: question.copy() for id_, question in questions.items()}
    await teacher.say(request_text)
    assert len(teacher.proposed) == 1

    await teacher.decide(REJECT)

    teacher.completed_reply()
    assert not qjudge.writes
    assert questions == original


async def test_the_teacher_picks_one_of_several_exams(qjudge, teacher):
    qjudge.add_exam("甲班期中考")
    qjudge.add_exam("期中考上機", contest_type="coding")
    wanted = qjudge.add_exam("乙班期中考")

    await teacher.say("檢查「期中考」")

    assert teacher.question["type"] == "ask_user"
    assert teacher.question["input_type"] == "choice"
    assert set(teacher.question["options"]) == {"甲班期中考", "乙班期中考"}

    await teacher.answer("乙班期中考")

    assert teacher.shown()[0]["contest_id"] == qjudge.contest_of(wanted[0])


async def test_an_exact_name_needs_no_question(qjudge, teacher):
    wanted = qjudge.add_exam("期中考")
    qjudge.add_exam("期中考補考")

    await teacher.say("檢查「期中考」")

    assert teacher.shown()[0]["contest_id"] == qjudge.contest_of(wanted[0])


async def test_each_message_of_a_conversation_starts_its_own_script(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")
    await teacher.say("檢查「期中考」")

    await teacher.say("修改「期中考」第 2 題")
    [proposal] = teacher.proposed
    await teacher.decide(APPROVE)
    before = qjudge.log.copy()
    await teacher.say("謝謝")

    teacher.completed_reply()
    assert qjudge.log == before
    assert qjudge.writes == [proposal]
    assert qjudge.question(second)["score"] == proposal["score"]


@pytest.mark.parametrize(("text", "has_exam"), [
    ("檢查「沒有這場」", False),
    ("修改「小考」第 2 題", True),
    ("檢查「小考」", True),
])
async def test_unavailable_exam_or_question_stops_before_editing(qjudge, teacher, text, has_exam):
    [only] = qjudge.add_exam("小考", questions=1)

    await teacher.say(text)

    teacher.completed_reply()
    [lookup] = [args for name, args in qjudge.log if name == "qjudge_browse"]
    assert lookup["search"] and lookup["search"] in text
    listed = [args["contest_id"] for name, args in qjudge.log if name == "qjudge_contest_manager"]
    assert listed == ([qjudge.contest_of(only)] if has_exam else [])
    assert not teacher.shown()
    assert not qjudge.writes


async def test_a_failed_tool_surfaces_the_detail_and_stops(qjudge, teacher, monkeypatch):
    detail = uuid4().hex
    monkeypatch.setattr(qjudge, "_answer", lambda *_: {"error": True, "detail": detail})

    await teacher.say("檢查「期中考」")

    assert detail in teacher.completed_reply()
    assert not teacher.shown()
    assert not qjudge.writes


# --- The endpoint itself ---


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=scripted_model.app), base_url="http://scripted-model"
    )


def _request(text: str, **fields: Any) -> dict[str, Any]:
    return {
        "model": "scripted", "stream": True, "tools": [],
        "messages": [{"role": "user", "content": text}], **fields,
    }


def _chunks(body: str) -> list[dict[str, Any]]:
    lines = [line.removeprefix("data: ") for line in body.splitlines() if line]
    assert lines[-1] == "[DONE]"
    return [json.loads(line) for line in lines[:-1]]


def _answer_parts(response: httpx.Response) -> list[str]:
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    chunks = _chunks(response.text)
    choices = [chunk["choices"][0] for chunk in chunks]
    assert all(not choice["delta"].get("tool_calls") for choice in choices)
    assert choices[-1]["finish_reason"] == "stop"
    assert all(choice["finish_reason"] is None for choice in choices[:-1])
    usage = chunks[-1]["usage"]
    assert usage["total_tokens"] == usage["prompt_tokens"] + usage["completion_tokens"] > 0
    parts = [choice["delta"]["content"] for choice in choices if choice["delta"].get("content")]
    assert "".join(parts).strip()
    return parts


async def test_the_slow_answer_arrives_over_several_seconds(monkeypatch):
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(scripted_model.asyncio, "sleep", sleep)
    async with _client() as client:
        # Instructions and page context stand in front of what the teacher wrote.
        response = await client.post(
            "/v1/chat/completions", json=_request(f"Instructions\n\n{scripted_model.SLOW_MESSAGE}")
        )

    parts = _answer_parts(response)
    assert len(parts) > 1
    assert len(waits) == len(parts) - 1
    assert 5 <= sum(waits) <= 20


async def test_an_unknown_message_gets_a_plain_answer_without_a_key():
    async with _client() as client:
        assert (await client.get("/health")).json() == {"ok": True}
        response = await client.post("/v1/chat/completions", json=_request("你好"))

    _answer_parts(response)


async def test_a_tool_the_agent_does_not_have_is_refused_by_name():
    async with _client() as client:
        response = await client.post("/v1/chat/completions", json=_request("檢查「期中考」"))

    assert response.status_code == 400
    assert "qjudge_browse" in response.text
