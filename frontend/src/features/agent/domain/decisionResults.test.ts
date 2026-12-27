import { describe, expect, it } from "vitest";
import type { CopilotApprovalDecision, CopilotMessage, CopilotToolPart } from "@copilot";
import type { ApprovalHistoryEntry } from "@/core/types/chatbot.types";
import {
  countDecisions,
  decisionResults,
  finishedExamWrites,
  withSentDecisions,
  type DecisionCount,
  type ShownDecision,
} from "./decisionResults";

let calls = 0;
const call = (
  action: string,
  output: unknown,
  extra: Partial<CopilotToolPart> & { questionId?: string } = {},
): CopilotToolPart => {
  const { questionId, ...part } = extra;
  calls += 1;
  return {
    type: "tool",
    toolCallId: `call-${calls}`,
    toolName: "qjudge_exam",
    state: "output-ready",
    input: { action, contest_id: "c1", question_id: questionId },
    output,
    ...part,
  };
};
const reply = (...parts: CopilotToolPart[]): CopilotMessage => ({
  id: "s1:2",
  role: "assistant",
  createdAt: new Date(0),
  parts,
});
const entry = (...types: ApprovalHistoryEntry["decisions"][number]["type"][]): ApprovalHistoryEntry => ({
  contentOffset: 0,
  decisions: types.map((type) => ({ type })),
});
/** A round as the server stores it, which is all there is after a reload. */
const stored = (...types: Parameters<typeof entry>): ShownDecision => ({ entry: entry(...types), leftOut: [], counts: null });
/** A round that was decided on this page. */
const live = (counts: DecisionCount[], ...types: Parameters<typeof entry>): ShownDecision => ({
  ...stored(...types),
  counts,
});

describe("decisionResults", () => {
  it("goes by what the tools returned, not by what was approved", () => {
    const message = reply(
      call("get", { id: "q1" }),
      call("update", { id: "q1" }, { questionId: "q1" }),
      call("update", { error: true, detail: "Refused" }, { questionId: "q2" }),
    );
    const one = { applied: 1, declined: 0 };
    expect(
      decisionResults(message, [live([one, one, { applied: 0, declined: 1 }], "approve", "edit", "reject")], false),
    ).toEqual([
      {
        applied: [{ action: "update", questionId: "q1", count: 1 }],
        failed: [{ action: "update", questionId: "q2", count: 1 }],
        running: 0,
        notRun: 0,
        declined: 1,
      },
    ]);
  });

  it.each([
    ["an error mark", { error: true, status: 400 }],
    ["JSON text", '{"error": true, "detail": "Refused"}'],
    ["content blocks", [{ type: "text", text: '{"error": true}' }]],
    ["a wrapped result", { result: { error: true } }],
    ["a failed batch", { is_error: true, content: "Refused" }],
  ])("reads a failure given as %s", (_case, output) => {
    const [result] = decisionResults(reply(call("update", output)), [stored("approve")], false);
    expect(result.failed).toHaveLength(1);
    expect(result.applied).toEqual([]);
  });

  it("counts a call that was reported as failed", () => {
    const [result] = decisionResults(reply(call("delete", "Timed out", { state: "error" })), [stored("approve")], false);
    expect(result.failed).toHaveLength(1);
  });

  it("gives every round its own calls", () => {
    const message = reply(
      call("create", { id: "n1" }),
      call("update", { id: "q2" }, { questionId: "q2" }),
      call("grade", { ok: true }, { toolName: "qjudge_grading" }),
    );
    const results = decisionResults(message, [stored("approve"), stored("reject"), stored("edit", "approve")], false);
    expect(results.map(({ applied }) => applied.map(({ action }) => action))).toEqual([
      ["create"],
      [],
      ["update", "grade"],
    ]);
  });

  it("tells calls that are still to come from calls that never ran", () => {
    const message = reply(call("update", undefined, { state: "input-ready" }));
    const history = [live([{ applied: 1, declined: 0 }, { applied: 3, declined: 0 }], "approve", "approve")];
    expect(decisionResults(message, history, true)[0]).toMatchObject({ running: 4, notRun: 0 });
    expect(decisionResults(message, history, false)[0]).toMatchObject({ running: 0, notRun: 4 });
  });
});

describe("new questions of one call", () => {
  const created = call("batch_create", { status: "success", created_count: 3 });
  const refused = call("batch_create", { error: true, rolled_back: 2 });

  it.each<[string, CopilotToolPart[], DecisionCount, "approve" | "edit" | "reject", object, object]>([
    ["applied", [created], { applied: 3, declined: 0 }, "approve", { applied: 3, declined: 0 }, { applied: null, declined: 0 }],
    ["partly declined", [created], { applied: 2, declined: 1 }, "edit", { applied: 2, declined: 1 }, { applied: null, declined: 0 }],
    ["declined", [], { applied: 0, declined: 3 }, "reject", { declined: 3 }, { declined: null }],
    ["failed", [refused], { applied: 3, declined: 0 }, "approve", { failed: 3, declined: 0 }, { failed: null, declined: 0 }],
  ])("are counted like the teacher decided when %s, and not guessed after a reload", (_case, parts, count, type, now, later) => {
    const numbers = (round: ShownDecision) => {
      const [{ applied, failed, declined }] = decisionResults(reply(...parts), [round], false);
      return {
        ...(applied.length > 0 && { applied: applied[0].count }),
        ...(failed.length > 0 && { failed: failed[0].count }),
        declined,
      };
    };
    expect(numbers(live([count], type))).toEqual(now);
    expect(numbers(stored(type))).toEqual(later);
  });

  it.each(["batch_create", "import_from_bank"])("are counted after a reload when %s ran as it was asked for", (action) => {
    const asked = (items: unknown) => call(action, {}, { input: { action, contest_id: "c1", items } });
    const countOf = (part: CopilotToolPart, type: "approve" | "edit") =>
      decisionResults(reply(part), [stored(type)], false)[0].applied[0].count;
    expect(countOf(asked([{}, {}, {}, {}, {}]), "approve")).toBe(5);
    expect(countOf(asked(undefined), "approve")).toBeNull();
    // The stored call can be the one from before the teacher took some out.
    expect(countOf(asked([{}, {}, {}, {}, {}]), "edit")).toBeNull();
  });

  it("have no number while they run when nobody can tell", () => {
    const round = live([{ applied: null, declined: 0 }, { applied: 1, declined: null }], "approve", "approve");
    expect(decisionResults(reply(), [round], true)[0]).toMatchObject({ running: null, notRun: 0, declined: null });
  });

  it("have no number when some of them could not be taken back", () => {
    const output = { error: true, rolled_back: 1, rollback_failed_ids: ["n1"] };
    const [{ failed }] = decisionResults(
      reply(call("batch_create", output)),
      [live([{ applied: 2, declined: 0 }], "approve")],
      false,
    );
    expect(failed).toEqual([{ action: "batch_create", questionId: null, count: null }]);
  });
});

describe("countDecisions", () => {
  const action = (name: string, items?: unknown) => ({
    name: "qjudge_exam",
    arguments: { action: name, contest_id: "c1", ...(items !== undefined && { items }) },
  });
  const actions = [action("update"), action("batch_create", [{}, {}, {}])];
  const twoItems: CopilotApprovalDecision = { type: "edit", args: { action: "batch_create", items: [{}, {}] } };

  it("counts every question, not every call", () => {
    expect(countDecisions([{ type: "edit", args: { score: 5 } }, twoItems], actions)).toEqual([
      { applied: 1, declined: 0 },
      { applied: 2, declined: 1 },
    ]);
    expect(countDecisions([{ type: "reject" }, { type: "approve" }], actions)).toEqual([
      { applied: 0, declined: 1 },
      { applied: 3, declined: 0 },
    ]);
    expect(countDecisions([{ type: "approve" }, { type: "reject" }], actions)[1]).toEqual({ applied: 0, declined: 3 });
  });

  it("counts imported questions, and has no number when the request does not tell", () => {
    const imports = [action("import_from_bank", [{}, {}, {}, {}, {}]), action("import_from_bank", "b1, b2")];
    expect(countDecisions([{ type: "approve" }, { type: "approve" }], imports)).toEqual([
      { applied: 5, declined: 0 },
      { applied: null, declined: 0 },
    ]);
    expect(countDecisions([{ type: "reject" }, { type: "reject" }], imports)).toEqual([
      { applied: 0, declined: 5 },
      { applied: 0, declined: null },
    ]);
  });

  it("leaves out what could not be sent as approved", () => {
    expect(countDecisions([{ type: "approve" }, { type: "reject" }], [action("delete"), action("update")], [1])).toEqual([
      { applied: 1, declined: 0 },
      { applied: 0, declined: 0 },
    ]);
  });
});

describe("finishedExamWrites", () => {
  it("lists finished writes to exams, whatever came of them", () => {
    const written = call("update", { id: "q1" });
    const failed = call("delete", { error: true });
    const message = reply(
      call("get", {}),
      written,
      failed,
      call("update", undefined, { state: "input-ready" }),
      call("grade", {}, { toolName: "qjudge_grading" }),
    );
    expect(finishedExamWrites(message)).toEqual([written.toolCallId, failed.toolCallId]);
  });
});

describe("withSentDecisions", () => {
  const first = entry("approve");
  const counts = [{ applied: 0, declined: 2 }];
  const sent = { position: 2, index: 1, entry: entry("reject"), leftOut: [], counts };

  it("shows what was just sent until the server returns it, and keeps what only this page knows", () => {
    expect(withSentDecisions([first], [sent])).toEqual([
      { entry: first, leftOut: [], counts: null },
      { entry: sent.entry, leftOut: [], counts },
    ]);
    const returned = entry("reject");
    expect(withSentDecisions([first, returned], [sent])).toEqual([
      { entry: first, leftOut: [], counts: null },
      { entry: returned, leftOut: [], counts },
    ]);
  });

  it("goes on telling what was left out", () => {
    const shown = withSentDecisions([first], [{ ...sent, index: 0, entry: first, leftOut: [1] }]);
    expect(shown).toEqual([{ entry: first, leftOut: [1], counts }]);
  });

  describe("when another device decided a round that this page never saw", () => {
    // Every round of this page is then further back than it thinks.
    const own = (index: number, ...types: Parameters<typeof entry>) => ({
      ...sent,
      index,
      entry: entry(...types),
      leftOut: [0],
      counts: types.map(() => ({ applied: 3, declined: 0 })),
    });
    const unknown = (item: ApprovalHistoryEntry): ShownDecision => ({ entry: item, leftOut: [], counts: null });

    it("does not put the numbers at a round that looks the same", () => {
      const both = [entry("approve"), entry("approve")];
      expect(withSentDecisions(both, [own(0, "approve")])).toEqual(both.map(unknown));
      const all = [...both, entry("approve")];
      expect(withSentDecisions(all, [own(0, "approve"), own(1, "approve")])).toEqual(all.map(unknown));
    });

    it("does not fail on a round with more actions", () => {
      const both = [entry("approve", "approve", "approve"), entry("approve")];
      const shown = withSentDecisions(both, [own(0, "approve")]);
      expect(shown).toEqual(both.map(unknown));
      const message = reply(...["q1", "q2", "q3", "q4"].map((questionId) => call("update", {}, { questionId })));
      expect(decisionResults(message, shown, false).map(({ applied }) => applied.length)).toEqual([3, 1]);
      expect(withSentDecisions(both.slice(0, 1), [own(0, "approve")])).toEqual([unknown(both[0])]);
    });

    it("keeps the numbers of a round that can only be in one place", () => {
      const all = [entry("approve"), entry("approve"), entry("approve")];
      const last = own(2, "approve");
      expect(withSentDecisions(all, [own(0, "approve"), last])).toEqual([
        unknown(all[0]),
        unknown(all[1]),
        { entry: all[2], leftOut: [0], counts: last.counts },
      ]);
    });
  });
});
