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
        self.log: list[tuple[str, str]] = []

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

    def tools(self, schemas: dict[str, Any]) -> list[StructuredTool]:
        def build(name: str) -> StructuredTool:
            async def call(**args: Any) -> str:
                self.log.append((name, args["action"]))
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

    @property
    def reply(self) -> str:
        """The final answer of a run that is over."""
        assert "__interrupt__" not in self._state
        return self._state["messages"][-1].content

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


@pytest.mark.parametrize(("operation", "kind", "action"), [
    ("出題", "generate", "create"), ("改題", "revise", "update"),
])
async def test_main_chat_continues_while_task_waits_for_approval(qjudge, mcp_schemas, operation, kind, action):
    _, second, _ = qjudge.add_exam("期中考")
    delegated = []

    async def delegate_work(kind: str, instruction: str):
        """Queue teacher work without executing it here."""
        delegated.append((kind, instruction))
        return {"session_id": str(uuid4())}

    main = Teacher(qjudge, mcp_schemas, tools=[StructuredTool.from_function(coroutine=delegate_work)])
    task = Teacher(qjudge, mcp_schemas, kind=SessionKind.TASK)
    await main.say(f"背景{operation}「期中考」")
    assert main.reply == f"我會在背景{operation}。"
    [(job_kind, instruction)] = delegated
    assert job_kind == kind
    assert not qjudge.log

    await task.say(instruction)
    [proposal] = task.proposed
    assert proposal["action"] == action
    if action == "update":
        assert qjudge.log[-1] == ("qjudge_exam", "get")
        assert proposal["expected_revision"] == qjudge.question(second)["updated_at"]
    await main.say("謝謝")
    assert main.reply == "收到。"
    assert ("qjudge_exam", action) not in qjudge.log
    await task.decide(APPROVE)
    assert qjudge.log.count(("qjudge_exam", action)) == 1
    assert task.reply == ("已新增 1 題。" if action == "create" else "已修改 1 題。")


@pytest.mark.parametrize(("request_text", "expected"), [
    ("修改「期中考」第 1 到 3 題", {"kind": "revise", "instruction": "修改「期中考」第 1 到 3 題"}),
    ("出一題「期中考」", {"kind": "generate", "instruction": "出一題「期中考」"}),
    ("檢查「期中考」", {"kind": "verify", "instruction": "檢查「期中考」"}),
])
def test_natural_teacher_request_uses_delegation_when_available(request_text, expected):
    step = scripted_model._next_step([{"role": "user", "content": request_text}], orchestrator=True)
    [call] = step.calls
    assert call.name == "delegate_work"
    assert call.args == expected


async def test_check_reports_findings_on_two_questions(qjudge, teacher):
    _, second, third = qjudge.add_exam("期中考")

    await teacher.say("檢查「期中考」")

    [shown] = teacher.shown()
    assert shown["contest_id"] == qjudge.contest_of(second)
    assert [(finding["question_id"], finding["field"]) for finding in shown["findings"]] == [
        (second, "score"), (third, "options"),
    ]
    assert teacher.reply == "2 題需要處理。"


async def test_one_question_is_changed_in_two_fields(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")

    await teacher.say("修改「期中考」第 2 題")

    contest_id = qjudge.contest_of(second)
    [proposal] = teacher.proposed
    assert proposal == {
        "action": "update", "contest_id": contest_id, "question_id": second,
        "score": 10, "prompt": "題目 2（請說明理由）",
        "expected_revision": qjudge.question(second)["updated_at"],
    }
    assert qjudge.log[-1] == ("qjudge_exam", "get")

    await teacher.decide({
        "type": "edit",
        "edited_action": {
            "name": "qjudge_exam",
            "args": {"action": "update", "contest_id": contest_id, "question_id": second, "score": 12},
        },
    })

    assert qjudge.question(second)["score"] == 12
    assert qjudge.question(second)["prompt"] == "題目 2"
    assert teacher.reply == "已修改 1 題。"


async def test_three_questions_are_changed_in_one_pause(qjudge, teacher):
    ids = qjudge.add_exam("期中考")

    await teacher.say("修改「期中考」第 1 到 3 題")

    assert [(args["question_id"], args["score"]) for args in teacher.proposed] == [
        (ids[0], 10), (ids[1], 20), (ids[2], 30),
    ]

    await teacher.decide(APPROVE, REJECT, APPROVE)

    assert [qjudge.question(id_)["score"] for id_ in ids] == [10, 50, 30]
    assert teacher.reply == "已修改 2 題。"


async def test_a_comment_brings_another_proposal_from_what_is_stored_now(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")
    await teacher.say("修改「期中考」第 2 題")
    qjudge.question(second)["prompt"] = "改過的題目"
    qjudge.question(second)["updated_at"] = "2026-01-02T00:00:00Z"

    await teacher.decide(comment("配分再低一點"))

    [proposal] = teacher.proposed
    assert proposal["question_id"] == second
    assert proposal["expected_revision"] == qjudge.question(second)["updated_at"]
    assert (proposal["score"], proposal["prompt"]) == (5, "改過的題目（請舉一個例子）")
    assert qjudge.question(second)["score"] == 50

    await teacher.decide(APPROVE)

    assert qjudge.question(second)["score"] == 5
    assert teacher.reply == "已修改 1 題。"


async def test_only_the_declined_questions_are_proposed_again_after_a_comment(qjudge, teacher):
    ids = qjudge.add_exam("期中考")
    await teacher.say("修改「期中考」第 1 到 3 題")

    await teacher.decide(APPROVE, comment("太高"), REJECT)

    assert [(args["question_id"], args["score"]) for args in teacher.proposed] == [(ids[1], 10)]
    await teacher.decide(APPROVE)
    assert [qjudge.question(id_)["score"] for id_ in ids] == [10, 10, 50]
    assert teacher.reply == "已修改 2 題。"


async def test_a_plain_rejection_ends_it(qjudge, teacher):
    _, second, _ = qjudge.add_exam("期中考")
    await teacher.say("修改「期中考」第 2 題")

    await teacher.decide(REJECT)

    assert teacher.reply == "好，先不修改。"
    assert qjudge.question(second)["score"] == 50


async def test_the_teacher_picks_one_of_several_exams(qjudge, teacher):
    qjudge.add_exam("甲班期中考")
    qjudge.add_exam("期中考上機", contest_type="coding")
    wanted = qjudge.add_exam("乙班期中考")

    await teacher.say("檢查「期中考」")

    assert teacher.question["type"] == "ask_user"
    assert teacher.question["input_type"] == "choice"
    assert teacher.question["options"] == ["甲班期中考", "乙班期中考"]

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
    assert len(teacher.proposed) == 1
    await teacher.decide(APPROVE)
    await teacher.say("謝謝")

    assert teacher.reply == "收到。"
    assert qjudge.question(second)["score"] == 10


@pytest.mark.parametrize(("text", "reply"), [
    ("檢查「沒有這場」", "找不到「沒有這場」。"),
    ("修改「小考」第 2 題", "這份考卷沒有第 2 題。"),
    ("檢查「小考」", "這份考卷沒有第 2 題。"),
])
async def test_a_script_that_cannot_go_on_says_why(qjudge, teacher, text, reply):
    qjudge.add_exam("小考", questions=1)

    await teacher.say(text)

    assert teacher.reply == reply


async def test_a_failed_tool_is_named_in_the_answer(qjudge, teacher, monkeypatch):
    monkeypatch.setattr(qjudge, "_answer", lambda *_: {"error": True, "detail": "No access"})

    await teacher.say("檢查「期中考」")

    assert "No access" in teacher.reply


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


async def test_the_slow_answer_arrives_over_several_seconds(monkeypatch):
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(scripted_model.asyncio, "sleep", sleep)
    async with _client() as client:
        # Instructions and page context stand in front of what the teacher wrote.
        response = await client.post(
            "/v1/chat/completions", json=_request("Instructions\n\n慢慢回答")
        )

    texts = [chunk["choices"][0]["delta"].get("content") for chunk in _chunks(response.text)]
    parts = [text for text in texts if text]
    assert len(waits) == len(parts) - 1
    assert 5 <= sum(waits) <= 20
    assert "".join(parts).endswith("說完了。")


async def test_an_unknown_message_gets_a_plain_answer_without_a_key():
    async with _client() as client:
        assert (await client.get("/health")).json() == {"ok": True}
        response = await client.post("/v1/chat/completions", json=_request("你好"))

    chunks = _chunks(response.text)
    assert chunks[0]["choices"][0]["delta"]["content"] == "收到。"
    assert chunks[-1]["choices"][0]["finish_reason"] == "stop"
    assert chunks[-1]["usage"]["total_tokens"] > 0


async def test_a_tool_the_agent_does_not_have_is_refused_by_name():
    async with _client() as client:
        response = await client.post("/v1/chat/completions", json=_request("檢查「期中考」"))

    assert response.status_code == 400
    assert "qjudge_browse" in response.text
