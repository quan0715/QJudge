"""OpenAI-compatible model that plays fixed scripts for the agent workspace E2E run.

Everything around it is real, so a script only knows what the teacher wrote and
what the tools returned. It keeps no state: for every request the script runs
again from the teacher's last message, over the tool results since then, and
the first step without results is the answer.
"""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator, Callable, Generator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse

SLOW_ANSWER = ("我先把整份考卷讀一遍。", *["再看下一段。"] * 18, "說完了。")
SLOW_ANSWER_PAUSE_SECONDS = 0.5

@dataclass(frozen=True)
class Call:
    name: str
    args: dict[str, Any]


@dataclass(frozen=True)
class Step:
    """One model turn: text, then tool calls whose results the script gets back."""

    calls: list[Call]
    text: str = ""


Script = Generator[Step, list[str], str]


class _Stop(Exception):
    """Ends a script early; its message is the answer."""


# --- What the tools returned ---


def _data(result: str) -> dict[str, Any]:
    try:
        data = json.loads(result)
    except ValueError:
        data = None
    if isinstance(data, dict) and data.keys() == {"result"}:
        data = data["result"]
    if not isinstance(data, dict) or data.get("error") is True or data.get("is_error") is True:
        raise _Stop(f"工具沒有成功：{result[:300]}")
    return data


def _write_outcome(result: str, question_id: str | None = None) -> str:
    """A comment is the only signal to ask for another review."""
    data = _data(result)
    review = data.get("teacher_review")
    if isinstance(review, dict) and review.get("decision") == "reject":
        feedback = review.get("feedback")
        return "revise" if isinstance(feedback, str) and feedback.strip() else "declined"
    saved = data.get("id")
    if not saved or (question_id is not None and saved != question_id):
        raise _Stop("無法確認題目是否已儲存。")
    return "applied"


# --- Parts of the scripts ---


def _open_exam(name: str) -> Generator[Step, list[str], tuple[str, list[str]]]:
    """Find a paper exam by name; returns its ID and those of its questions."""
    [found] = yield Step([Call("qjudge_browse", {"action": "list_contests", "search": name})])
    exams = [row for row in _data(found)["items"] if row["contest_type"] == "paper_exam"]
    exams = [row for row in exams if row["name"] == name] or exams
    if not exams:
        raise _Stop(f"找不到「{name}」。")
    if len(exams) > 1:
        [answer] = yield Step([Call("ask_user", {
            "question": "要看哪一場考試？",
            "options": [row["name"] for row in exams],
            "input_type": "choice",
        })])
        chosen = _data(answer)["answer"]
        exams = [row for row in exams if row["name"] == chosen]
        if not exams:
            raise _Stop(f"找不到「{chosen}」。")
    contest_id = exams[0]["contest_id"]
    [listed] = yield Step([
        Call("qjudge_contest_manager", {"action": "list_problems", "contest_id": contest_id})
    ])
    return contest_id, [row["id"] for row in _data(listed)["items"]]


def _question_id(question_ids: list[str], number: int) -> str:
    if not 1 <= number <= len(question_ids):
        raise _Stop(f"這份考卷沒有第 {number} 題。")
    return question_ids[number - 1]


# Fields to propose for a question, by its number, its stored values and the round.
Proposal = Callable[[int, dict[str, Any], int], dict[str, Any]]


def _change(name: str, numbers: range, propose: Proposal) -> Script:
    contest_id, question_ids = yield from _open_exam(name)
    waiting = {number: _question_id(question_ids, number) for number in numbers}
    applied = 0
    text = "建議這樣修改。"
    for attempt in range(10):
        about = [{"contest_id": contest_id, "question_id": id_} for id_ in waiting.values()]
        stored = yield Step([Call("qjudge_exam", {"action": "get", **ids}) for ids in about])
        results = yield Step([
            Call("qjudge_exam", {
                "action": "update", **ids, **propose(number, _data(question), attempt),
                "expected_revision": _data(question)["updated_at"],
            })
            for number, ids, question in zip(waiting, about, stored, strict=True)
        ], text)
        revised = {}
        for (number, id_), result in zip(waiting.items(), results, strict=True):
            outcome = _write_outcome(result, id_)
            if outcome == "applied":
                applied += 1
            elif outcome == "revise":
                revised[number] = id_
        waiting = revised
        if not waiting:
            break
        text = "依你的意見改成這樣。"
    return f"已修改 {applied} 題。" if applied else "好，先不修改。"


# --- The scripts, by what the teacher writes ---


def _check(name: str) -> Script:
    contest_id, question_ids = yield from _open_exam(name)
    yield Step([Call("show_in_workspace", {
        "contest_id": contest_id,
        "findings": [
            {
                "question_id": _question_id(question_ids, 2),
                "field": "score",
                "message": "配分高於其他題",
            },
            {
                "question_id": _question_id(question_ids, 3),
                "field": "options",
                "message": "有兩個選項都正確",
            },
        ],
    })])
    return "2 題需要處理。"


def _change_one(name: str, number: str) -> Script:
    def propose(_number: int, question: dict[str, Any], attempt: int) -> dict[str, Any]:
        score, addition = (10, "（請說明理由）") if attempt == 0 else (5, "（請舉一個例子）")
        return {"score": score, "prompt": f"{question['prompt']}{addition}"}

    return _change(name, range(int(number), int(number) + 1), propose)


def _change_several(name: str, first: str, last: str) -> Script:
    def propose(number: int, _question: dict[str, Any], attempt: int) -> dict[str, Any]:
        return {"score": number * (10 if attempt == 0 else 5)}

    return _change(name, range(int(first), int(last) + 1), propose)


def _assign(kind: str, instruction: str, operation: str) -> Script:
    args = {"kind": kind, "instruction": instruction}
    [result] = yield Step([Call("delegate_work", args)])
    if not _data(result).get("session_id"):
        raise _Stop("沒有建立任務。")
    return f"我會在背景{operation}。"


def _delegate(operation: str, name: str) -> Script:
    kind, instruction = (
        ("generate", f"出一題「{name}」") if operation == "出題"
        else ("revise", f"修改「{name}」第 2 題")
    )
    return _assign(kind, instruction, operation)


def _create(name: str) -> Script:
    contest_id, _ = yield from _open_exam(name)
    [result] = yield Step([Call("qjudge_exam", {
        "action": "create", "contest_id": contest_id, "question_type": "short_answer",
        "prompt": "推入堆疊的最後一個元素會在何時取出？", "correct_answer": "最先取出", "score": 5,
    })], "先看看這題。")
    return "已新增 1 題。" if _write_outcome(result) == "applied" else "好，先不新增。"


SCRIPTS: tuple[tuple[re.Pattern[str], Callable[..., Script]], ...] = (
    (re.compile(r"背景(出題|改題)「(.+)」"), _delegate),
    (re.compile(r"出一題「(.+)」"), _create),
    (re.compile(r"檢查「(.+)」"), _check),
    (re.compile(r"修改「(.+)」第 (\d+) 題"), _change_one),
    (re.compile(r"修改「(.+)」第 (\d+) 到 (\d+) 題"), _change_several),
)
SLOW_MESSAGE = "慢慢回答"
PLAIN_ANSWER = "收到。"


# --- One request ---


def _text(content: Any) -> str:
    if isinstance(content, list):
        return "".join(
            block if isinstance(block, str) else block.get("text", "") for block in content
        )
    return content or ""


def _teacher_text(message: dict[str, Any]) -> str:
    # The first message starts with the agent's instructions, and any message
    # can start with the page the teacher was on.
    lines = [line.strip() for line in _text(message["content"]).splitlines()]
    return next((line for line in reversed(lines) if line), "")


def _results(messages: list[dict[str, Any]]) -> list[list[str]]:
    """Tool results by model turn, each in the order of its calls."""
    by_call = {
        message["tool_call_id"]: _text(message["content"])
        for message in messages if message["role"] == "tool"
    }
    return [
        [by_call[call["id"]] for call in message["tool_calls"]]
        for message in messages if message["role"] == "assistant" and message.get("tool_calls")
    ]


def _next_step(messages: list[dict[str, Any]], *, orchestrator: bool = False) -> Step:
    start = max(index for index, message in enumerate(messages) if message["role"] == "user")
    text = _teacher_text(messages[start])
    for pattern, script in SCRIPTS:
        if match := pattern.fullmatch(text):
            break
    else:
        return Step([], PLAIN_ANSWER)
    if orchestrator and script in (_change_one, _change_several):
        running = _assign("revise", text, "改題")
    elif orchestrator and script is _check:
        running = _assign("verify", text, "檢查")
    elif orchestrator and script is _create:
        running = _assign("generate", text, "出題")
    else:
        running = script(*match.groups())
    try:
        step = next(running)
        for results in _results(messages[start:]):
            step = running.send(results)
        return step
    except StopIteration as end:
        return Step([], end.value)
    except _Stop as end:
        return Step([], str(end))


app = FastAPI(title="QJudge scripted model")


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@app.post("/v1/chat/completions")
async def chat_completions(request: Request) -> StreamingResponse:
    payload = await request.json()
    messages = payload.get("messages") or []
    if not payload.get("stream") or not any(m.get("role") == "user" for m in messages):
        raise HTTPException(status_code=400, detail="Streaming chat request required")
    is_slow = _teacher_text(messages[-1]) == SLOW_MESSAGE
    offered = {tool["function"]["name"] for tool in payload.get("tools") or []}
    step = Step([]) if is_slow else _next_step(messages, orchestrator="delegate_work" in offered)
    if missing := {call.name for call in step.calls} - offered:
        raise HTTPException(
            status_code=400, detail=f"The agent does not offer: {', '.join(sorted(missing))}"
        )

    base = {
        "id": f"chatcmpl-{uuid4().hex}",
        "object": "chat.completion.chunk",
        "created": int(datetime.now(UTC).timestamp()),
        "model": payload.get("model"),
    }

    def chunk(delta: dict[str, Any], finish_reason: str | None = None, **fields: Any) -> str:
        choice = {"index": 0, "delta": delta, "finish_reason": finish_reason}
        return f"data: {json.dumps({**base, 'choices': [choice], **fields})}\n\n"

    async def chunks() -> AsyncIterator[str]:
        for index, part in enumerate(SLOW_ANSWER if is_slow else (step.text,)):
            if index:
                await asyncio.sleep(SLOW_ANSWER_PAUSE_SECONDS)
            yield chunk({"role": "assistant", "content": part})
        for index, call in enumerate(step.calls):
            function = {"name": call.name, "arguments": json.dumps(call.args, ensure_ascii=False)}
            yield chunk({"tool_calls": [
                {"index": index, "id": f"call_{uuid4().hex}", "type": "function", "function": function}
            ]})
        yield chunk(
            {},
            "tool_calls" if step.calls else "stop",
            usage={"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        )
        yield "data: [DONE]\n\n"

    return StreamingResponse(chunks(), media_type="text/event-stream")
