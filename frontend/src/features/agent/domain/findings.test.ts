import { describe, expect, it } from "vitest";
import type { CopilotMessage, CopilotToolPart } from "@copilot";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import { openFindings, readWorkspaceViews, type WorkspaceView } from "./findings";

const SHOWN_AT = "2026-12-25T02:00:00.123456+00:00";
const finding = (question_id: string, field = "score", message = `Problem in ${question_id}`) => ({
  question_id,
  field,
  message,
});

const shown = (workspace: Record<string, unknown> = {}) => ({
  workspace: { contest_id: "c1", question_id: null, findings: null, shown_at: SHOWN_AT, ...workspace },
});

const call = (output: unknown, extra: Partial<CopilotToolPart> = {}): CopilotToolPart => ({
  type: "tool",
  toolCallId: "call-1",
  toolName: "show_in_workspace",
  state: "output-ready",
  output,
  ...extra,
});

const message = (...parts: CopilotMessage["parts"]): CopilotMessage => ({
  id: "s1:2",
  role: "assistant",
  createdAt: new Date(SHOWN_AT),
  parts,
});

describe("readWorkspaceViews", () => {
  const output = shown({ question_id: "q2", findings: [finding("q2")] });
  const view: WorkspaceView = {
    toolCallId: "call-1",
    contestId: "c1",
    questionId: "q2",
    shownAt: SHOWN_AT,
    findings: [{ questionId: "q2", field: "score", message: "Problem in q2" }],
  };

  it.each([
    ["an object", output],
    ["a JSON string", JSON.stringify(output)],
  ])("reads a result given as %s", (_case, result) => {
    expect(readWorkspaceViews([message({ type: "text", text: "Done" }, call(result))])).toEqual([view]);
  });

  it("keeps the order of the calls", () => {
    const views = readWorkspaceViews([
      message(call(output, { toolCallId: "a" }), call(output, { toolCallId: "b" })),
      message(call(output, { toolCallId: "c" })),
    ]);
    expect(views.map(({ toolCallId }) => toolCallId)).toEqual(["a", "b", "c"]);
  });

  it("tells a check without problems from only showing the exam", () => {
    const read = (findings: unknown) => readWorkspaceViews([message(call(shown({ findings })))])[0].findings;
    expect(read([])).toEqual([]);
    expect(read(null)).toBeNull();
    expect(read(undefined)).toBeNull();
  });

  it.each<[string, CopilotToolPart]>([
    ["a failed call", call(output, { state: "error" })],
    ["a call that is still running", call(output, { state: "input-ready" })],
    ["a subagent's call", call(output, { parentToolCallId: "task-1" })],
    ["another tool", call(output, { toolName: "qjudge_exam" })],
    ["text that is not JSON", call("Error: ToolException")],
    ["nothing", call(undefined)],
    ["a list", call([output])],
    ["a result without a workspace", call({})],
    ["a result without an exam", call(shown({ contest_id: "" }))],
    ["a result without a time", call(shown({ shown_at: undefined }))],
    ["a time that cannot be read", call(shown({ shown_at: "yesterday" }))],
  ])("ignores %s", (_case, part) => {
    expect(readWorkspaceViews([message(part)])).toEqual([]);
  });

  it("drops only the findings that cannot be read", () => {
    const findings = [
      finding("q1", "nope"),
      { question_id: 3, field: "score", message: "x" },
      { question_id: "q1", field: "score" },
      finding("q1", "score", "  "),
      null,
      "q1",
      finding("q2", "prompt"),
    ];
    expect(readWorkspaceViews([message(call(shown({ findings })))])[0].findings).toEqual([
      { questionId: "q2", field: "prompt", message: "Problem in q2" },
    ]);
  });

  it.each([[[finding("q1", "nope")]], ["none"], [{}]])(
    "does not read %j as a check that found nothing",
    (findings) => {
      expect(readWorkspaceViews([message(call(shown({ findings })))])[0].findings).toBeNull();
    },
  );
});

describe("openFindings", () => {
  const question = (id: string, extra: Partial<ExamQuestion> = {}): ExamQuestion => ({
    id,
    contestId: "c1",
    questionType: "single_choice",
    prompt: `Prompt ${id}`,
    options: ["Alpha", "Beta"],
    correctAnswer: 0,
    explanation: "",
    score: 5,
    order: Number(id.slice(1)),
    createdAt: "2026-12-25T01:00:00Z",
    updatedAt: "2026-12-25T01:00:00Z",
    ...extra,
  });
  const questions = [question("q1"), question("q2"), question("q3")];
  const view = (findings: string[] | null, extra: Partial<WorkspaceView> = {}): WorkspaceView => ({
    toolCallId: "call",
    contestId: "c1",
    questionId: null,
    shownAt: "2026-12-25T02:00:00+00:00",
    findings: findings && findings.map((questionId) => ({ questionId, field: "score", message: questionId })),
    ...extra,
  });
  const openIds = (views: WorkspaceView[], paper = questions) =>
    openFindings(views, "c1", paper).map(({ questionId }) => questionId);

  it("shows the last check of this exam only", () => {
    expect(openIds([view(["q1"]), view(["q2", "q3"]), view(["q1"], { contestId: "c2" })])).toEqual(["q2", "q3"]);
  });

  it("keeps the findings when the exam is only shown again", () => {
    expect(openIds([view(["q1"]), view(null)])).toEqual(["q1"]);
  });

  it("clears them when a later check finds nothing", () => {
    expect(openIds([view(["q1"]), view([])])).toEqual([]);
  });

  it("puts them in the order of the paper", () => {
    expect(openIds([view(["q3", "q1", "q3"])])).toEqual(["q1", "q3", "q3"]);
  });

  it("leaves out questions that are gone or never belonged to the exam", () => {
    expect(openIds([view(["q9", "q2"])])).toEqual(["q2"]);
  });

  it.each([
    ["before", "2026-12-25T01:59:59.999Z", ["q1"]],
    ["at the same moment, written differently", "2026-12-25T02:00:00Z", ["q1"]],
    ["at the same moment, in another time zone", "2026-12-25T10:00:00+08:00", ["q1"]],
    ["after", "2026-12-25T02:00:00.001Z", []],
    ["after, in another time zone", "2026-12-25T10:00:01+08:00", []],
    ["at an unknown time", "", ["q1"]],
  ])("with a question saved %s", (_case, updatedAt, expected) => {
    expect(openIds([view(["q1"])], [question("q1", { updatedAt })])).toEqual(expected);
  });

  it("adds what the program checks, also without a check by the agent", () => {
    const paper = [
      question("q1", { correctAnswer: null, options: ["Option A", "Beta"] }),
      question("q2", { prompt: "New question", updatedAt: "2026-12-25T03:00:00Z" }),
    ];
    const checks = [
      { source: "check", questionId: "q1", field: "correct_answer", checkKind: "missingAnswer" },
      { source: "check", questionId: "q1", field: "options", checkKind: "defaultContent" },
      { source: "check", questionId: "q2", field: "prompt", checkKind: "defaultContent" },
    ];
    expect(openFindings([], "c1", paper)).toEqual(checks);
    expect(openFindings([view(["q1", "q2"])], "c1", paper)).toEqual([
      { source: "agent", questionId: "q1", field: "score", message: "q1" },
      ...checks,
    ]);
  });
});

it("distinguishes exam settings, written papers and completed draft creation", () => {
  const create = { toolName: "qjudge_contest_manager", input: { action: "create" } };
  const result = { contest_id: "new", contest_status: "draft" };
  const views = readWorkspaceViews([message(
    call(shown({ workbench: "exam" })),
    call(shown({ question_id: "q2" })),
    call(JSON.stringify([{ type: "text", text: JSON.stringify(result) }]), create),
    call({ error: true, result }, create),
    call(result, { ...create, parentToolCallId: "other" }),
    call(result, { ...create, state: "error" }),
    call({ id: "c1" }, { ...create, input: { action: "update", contest_id: "c2" } }),
  )]);
  expect(views.map((view) => [view.workbench ?? "paper", view.contestId, view.questionId])).toEqual([
    ["exam", "c1", null], ["paper", "c1", "q2"], ["exam", "new", null],
  ]);
});
