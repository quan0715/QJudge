import { describe, expect, it } from "vitest";
import type { CopilotApprovalRequest } from "@copilot";
import { questionFixture } from "@/features/contest/screens/settings/workbench/edit/workbenchEdit.fixture";
import {
  changedBlocks,
  createDraft,
  proposalError,
  readPendingRequest,
  requiredGradesActions,
  toggleSkipped,
  type Proposal,
  type ProposalDraft,
} from "./proposals";

const q1 = questionFixture("q1", { score: 10, options: ["A", "B"], correctAnswer: 0 });
const essay = questionFixture("q1", {
  questionType: "essay",
  options: [],
  correctAnswer: "Because",
  score: 10,
});

const target = { action: "update", contest_id: "c1", question_id: "q1" };
const update = (fields: Record<string, unknown>) => ({ ...target, ...fields });
const requestOf = (...args: unknown[]): CopilotApprovalRequest => ({
  actions: args.map((item) => ({
    name: "qjudge_exam",
    arguments: item as Record<string, unknown>,
  })),
  allowedDecisions: ["approve", "reject"],
});
const proposalsOf = (...args: unknown[]): Proposal[] => {
  const pending = readPendingRequest(requestOf(...args));
  if (pending.kind !== "workspace") throw new Error("expected a workspace request");
  return pending.proposals;
};
const withForm = (
  draft: ProposalDraft,
  form: Partial<ProposalDraft["form"]>,
): ProposalDraft => ({ ...draft, form: { ...draft.form, ...form } });

describe("readPendingRequest", () => {
  it("lists one proposal per question, keyed by its place in the request", () => {
    const pending = readPendingRequest(
      requestOf(
        update({ score: 6, existing_grades_action: "keep" }),
        { action: "delete", contest_id: "c1", question_id: "q2" },
        { action: "create", contest_id: "c1", question_type: "essay", prompt: "P" },
        {
          action: "batch_create",
          contest_id: "c1",
          mode: "append",
          items: [
            { question_type: "essay", prompt: "A" },
            { question_type: "essay", prompt: "B" },
          ],
        },
      ),
    );
    expect(pending).toEqual({
      kind: "workspace",
      contestId: "c1",
      proposals: [
        { key: "0", actionIndex: 0, kind: "update", contestId: "c1", questionId: "q1", args: { score: 6 } },
        { key: "1", actionIndex: 1, kind: "delete", contestId: "c1", questionId: "q2", args: {} },
        { key: "2", actionIndex: 2, kind: "create", contestId: "c1", questionId: null, args: { question_type: "essay", prompt: "P" } },
        { key: "3:0", actionIndex: 3, kind: "create", contestId: "c1", questionId: null, args: { question_type: "essay", prompt: "A" } },
        { key: "3:1", actionIndex: 3, kind: "create", contestId: "c1", questionId: null, args: { question_type: "essay", prompt: "B" } },
      ],
    });
  });

  it("treats null as not given and reads a score written as text", () => {
    const [proposal] = proposalsOf(
      update({ score: "6", prompt: null, items: null, mode: null }),
    );
    expect(proposal.args).toEqual({ score: 6 });
  });

  const items = [{ question_type: "essay", prompt: "A" }];
  const batch = { action: "batch_create", contest_id: "c1", items };
  it.each<[string, unknown[]]>([
    ["no actions", []],
    ["two exams", [update({ score: 6 }), { ...update({ score: 6 }), contest_id: "c2", question_id: "q2" }]],
    ["the same question twice", [update({ score: 6 }), update({ prompt: "P" })]],
    ["an import from a bank", [{ ...batch, action: "import_from_bank" }]],
    ["an overwrite", [{ ...batch, mode: "overwrite" }]],
    ["an unknown mode", [{ ...batch, mode: "replace" }]],
    ["a readable action next to an unreadable one", [update({ score: 6 }), { action: "update" }]],
    ["no arguments", [undefined]],
    ["null arguments", [null]],
    ["a list as arguments", [[]]],
    ["an unknown action", [update({ action: "merge", score: 6 })]],
    ["no exam", [{ action: "update", question_id: "q1", score: 6 }]],
    ["a numeric question id", [update({ question_id: 1, score: 6 })]],
    ["no question id", [{ action: "delete", contest_id: "c1" }]],
    ["nothing to change", [update({ existing_grades_action: "keep", score: null })]],
    ["a field the teacher would not see", [update({ score: 6, order: 3 })]],
    ["items on an update", [update({ score: 6, items })]],
    ["a grade choice on a create", [{ action: "create", contest_id: "c1", ...items[0], existing_grades_action: "keep" }]],
    ["an unknown type", [update({ question_type: "matching" })]],
    ["a prompt that is not text", [update({ prompt: { text: "P" } })]],
    ["a score that is not a number", [update({ score: "six" })]],
    ["a boolean score", [update({ score: true })]],
    ["options that are not a list", [update({ options: "AB" })]],
    ["an option that is not text", [update({ options: ["A", 1] })]],
    ["a boolean answer", [update({ correct_answer: true })]],
    ["a fractional answer", [update({ correct_answer: [0.5] })]],
    ["an answer object", [update({ correct_answer: { index: 1 } })]],
    ["a create without a type", [{ action: "create", contest_id: "c1", prompt: "P" }]],
    ["a create without a prompt", [{ action: "create", contest_id: "c1", question_type: "essay", prompt: " " }]],
    ["an empty batch", [{ ...batch, items: [] }]],
    ["a batch without items", [{ ...batch, items: undefined }]],
    ["an unreadable item", [{ ...batch, items: [...items, null] }]],
    ["an unknown field in an item", [{ ...batch, items: [{ ...items[0], order: null }] }]],
  ])("falls back to the card for %s", (_name, args) => {
    expect(readPendingRequest(requestOf(...args))).toEqual({ kind: "card" });
  });

  it("falls back to the card when another tool is in the same round", () => {
    const request = requestOf(update({ score: 6 }));
    request.actions.push({ name: "qjudge_grading", arguments: { ...target } });
    expect(readPendingRequest(request)).toEqual({ kind: "card" });
  });
});

describe("createDraft", () => {
  it("starts undecided with the proposed values over the original", () => {
    const [proposal] = proposalsOf(update({ score: 6 }));
    const draft = createDraft(proposal, q1);
    expect(draft).toMatchObject({ skipped: [], verdict: null, gradesAction: null });
    expect(draft.form).toMatchObject({ score: "6", prompt: "Prompt q1", singleAnswerIndex: "0" });
  });

  it("reads an index written as text the way the tool does", () => {
    const [text] = proposalsOf(update({ correct_answer: "1" }));
    const [number] = proposalsOf(update({ correct_answer: 1 }));
    expect(createDraft(text, q1).form).toEqual(createDraft(number, q1).form);
    expect(createDraft(text, q1).form.singleAnswerIndex).toBe("1");
    const [list] = proposalsOf(
      update({ question_type: "multiple_choice", correct_answer: ["0", " 1 "] }),
    );
    expect(createDraft(list, q1).form.multiAnswerIndexes).toEqual(["0", "1"]);
  });

  it("keeps a written answer of digits as text", () => {
    const [proposal] = proposalsOf(update({ correct_answer: "007" }));
    const short = { ...essay, questionType: "short_answer" as const };
    expect(createDraft(proposal, short).form.shortAnswer).toBe("007");
  });

  it("shows double-escaped line breaks as the line breaks the tool will save", () => {
    const [proposal] = proposalsOf(
      update({ prompt: "a\\nb", explanation: 'x\nprintf("\\n")' }),
    );
    const { form } = createDraft(proposal, q1);
    expect(form.prompt).toBe("a\nb");
    expect(form.explanation).toBe('x\nprintf("\\n")');
  });

  it("shows a new question with the score the server would give it", () => {
    const [proposal] = proposalsOf({
      action: "create", contest_id: "c1", question_type: "essay", prompt: "P",
    });
    expect(createDraft(proposal, null).form).toMatchObject({
      questionType: "essay", prompt: "P", score: "1", answerFormat: "plain_text",
    });
  });

  it("does not throw when the question is gone", () => {
    const [change, removal] = proposalsOf(update({ score: 6 }), {
      action: "delete", contest_id: "c1", question_id: "q2",
    });
    expect(createDraft(change, null).form.score).toBe("6");
    expect(createDraft(removal, null).verdict).toBeNull();
  });
});

describe("toggleSkipped", () => {
  it("restores the type, options and answer together, then proposes them again", () => {
    const [proposal] = proposalsOf(
      update({
        question_type: "multiple_choice",
        options: ["A", "B", "C"],
        correct_answer: [0, 2],
        score: 6,
      }),
    );
    const draft = createDraft(proposal, q1);
    const skipped = toggleSkipped(draft, "answer", proposal, q1);
    expect(skipped.skipped).toEqual(["answer"]);
    expect(skipped.form).toEqual({ ...createDraft(proposal, q1).form, ...{
      questionType: "single_choice",
      options: ["A", "B"],
      singleAnswerIndex: "0",
      multiAnswerIndexes: [],
    } });
    expect(skipped.form.score).toBe("6");
    expect(toggleSkipped(skipped, "answer", proposal, q1)).toEqual(draft);
    expect(draft.skipped).toEqual([]);
  });

  it("keeps what the teacher typed in other blocks", () => {
    const [proposal] = proposalsOf(update({ score: 6, prompt: "New" }));
    const draft = withForm(createDraft(proposal, q1), { score: "5" });
    const skipped = toggleSkipped(draft, "prompt", proposal, q1);
    expect(skipped.form).toMatchObject({ score: "5", prompt: "Prompt q1" });
  });
});

describe("changedBlocks", () => {
  it("lists only blocks that differ from the original", () => {
    const [proposal] = proposalsOf(update({ score: 10, prompt: "New", correct_answer: 1 }));
    const { form } = createDraft(proposal, q1);
    expect(changedBlocks(q1, form)).toEqual(["prompt", "answer"]);
    expect(changedBlocks(q1, { ...form, explanation: "Why" })).toContain("explanation");
    expect(changedBlocks(q1, { ...form, singleAnswerIndex: "" })).toContain("answer");
  });

  it("ignores spaces that are not saved", () => {
    const [proposal] = proposalsOf(update({ prompt: " Prompt q1 " }));
    expect(changedBlocks(q1, createDraft(proposal, q1).form)).toEqual([]);
  });

  it("counts everything a new question has", () => {
    const item = { action: "create", contest_id: "c1", question_type: "essay", prompt: "P" };
    const [plain] = proposalsOf(item);
    const [explained] = proposalsOf({ ...item, explanation: "Why" });
    expect(changedBlocks(null, createDraft(plain, null).form)).toEqual(["score", "prompt", "answer"]);
    expect(changedBlocks(null, createDraft(explained, null).form)).toContain("explanation");
  });
});

describe("requiredGradesActions", () => {
  const formOf = (question: typeof q1, fields: Record<string, unknown>) =>
    createDraft(proposalsOf(update(fields))[0], question).form;

  it("depends on the question type and on what changed", () => {
    expect(requiredGradesActions(q1, formOf(q1, { score: 6 }), true)).toEqual(["regrade"]);
    expect(requiredGradesActions(q1, formOf(q1, { correct_answer: 1 }), true)).toEqual(["regrade"]);
    expect(requiredGradesActions(essay, formOf(essay, { score: 6 }), true)).toEqual(["keep", "mark_pending"]);
    expect(requiredGradesActions(essay, formOf(essay, { correct_answer: "New" }), true)).toEqual(["keep", "mark_pending"]);
    expect(requiredGradesActions(q1, formOf(q1, { prompt: "New", options: ["A", "B2"] }), true)).toEqual([]);
  });

  it("is empty when nobody has answered or nothing saved changes", () => {
    expect(requiredGradesActions(q1, formOf(q1, { score: 6 }), false)).toEqual([]);
    expect(requiredGradesActions(q1, { ...formOf(q1, { prompt: "New" }), score: "010" }, true)).toEqual([]);
    expect(requiredGradesActions(essay, formOf(essay, { correct_answer: "Because " }), true)).toEqual([]);
  });
});

describe("proposalError", () => {
  const errorOf = (
    fields: Record<string, unknown>,
    form: Partial<ProposalDraft["form"]> = {},
    { question = q1, answered = false }: { question?: typeof q1 | null; answered?: boolean } = {},
  ) => {
    const [proposal] = proposalsOf(update(fields));
    return proposalError(proposal, withForm(createDraft(proposal, question), form), question, answered);
  };

  it("accepts a plain change", () => {
    expect(errorOf({ score: 6 })).toBeNull();
  });

  it.each(["0", "-1", "2.5", "", "abc", "1e1"])("refuses the score %j", (score) => {
    expect(errorOf({ score: 6 }, { score })).toBe("invalidScore");
    expect(errorOf({ prompt: "New" }, { score })).toBe("invalidScore");
  });

  it("refuses an invalid score proposed by the agent", () => {
    expect(errorOf({ score: 0 })).toBe("invalidScore");
    expect(errorOf({ score: 2.5 })).toBe("invalidScore");
  });

  it("checks the options", () => {
    expect(errorOf({ options: ["A"] })).toBe("minOptions");
    expect(errorOf({ options: ["A", " "] })).toBe("blankOption");
  });

  it("refuses an answer the tool cannot clear", () => {
    expect(errorOf({ score: 6 }, { singleAnswerIndex: "" })).toBe("answerRequired");
    expect(errorOf({ correct_answer: "Better" }, { essayReferenceAnswer: " " }, { question: essay })).toBe("answerRequired");
  });

  it("refuses an answer that points at no option", () => {
    expect(errorOf({ correct_answer: "B" })).toBe("answerRequired");
    expect(errorOf({ correct_answer: 5 })).toBe("answerRequired");
    expect(errorOf({ question_type: "multiple_choice" })).toBe("answerRequired");
    expect(errorOf({ score: 6 }, { singleAnswerIndex: "4" })).toBe("answerRequired");
    // The server checks a stored answer again when the options are sent.
    const legacy = { ...q1, correctAnswer: "B" };
    expect(errorOf({ options: ["A", "C"] }, {}, { question: legacy })).toBe("answerRequired");
    expect(errorOf({ score: 6 }, {}, { question: legacy })).toBeNull();
    // As a written answer the stored value would show up again after the save.
    expect(errorOf({ question_type: "short_answer", correct_answer: "" }, {}, { question: legacy })).toBe("answerRequired");
  });

  it("leaves an answer that was never set alone", () => {
    const unset = { ...q1, correctAnswer: null };
    expect(errorOf({ score: 6 }, {}, { question: unset })).toBeNull();
    const [create] = proposalsOf({
      action: "create", contest_id: "c1", question_type: "essay", prompt: "P", score: 5,
    });
    expect(proposalError(create, createDraft(create, null), null, true)).toBeNull();
  });

  it("asks what happens to existing grades until the teacher picks a fitting answer", () => {
    const [proposal] = proposalsOf(update({ score: 6, existing_grades_action: "keep" }));
    const draft = createDraft(proposal, q1);
    expect(proposalError(proposal, draft, q1, true)).toBe("gradesActionRequired");
    expect(proposalError(proposal, { ...draft, gradesAction: "keep" }, q1, true)).toBe("gradesActionRequired");
    expect(proposalError(proposal, { ...draft, gradesAction: "regrade" }, q1, true)).toBeNull();
    expect(proposalError(proposal, draft, q1, false)).toBeNull();
  });

  it("refuses what an answered exam does not allow", () => {
    const [removal] = proposalsOf({ action: "delete", contest_id: "c1", question_id: "q1" });
    expect(proposalError(removal, createDraft(removal, q1), q1, true)).toBe("answeredExam");
    expect(proposalError(removal, createDraft(removal, q1), q1, false)).toBeNull();

    const three = { ...q1, options: ["A", "B", "C"] };
    const answered = { question: three, answered: true };
    expect(errorOf({ question_type: "multiple_choice", correct_answer: [0] }, {}, answered)).toBe("answeredExam");
    expect(errorOf({ options: ["B", "A", "C"] }, {}, answered)).toBe("answeredExam");
    expect(errorOf({ options: ["A", "B"] }, {}, answered)).toBe("answeredExam");
    expect(errorOf({ options: ["A", "B2", "C", "D"] }, {}, answered)).toBeNull();
    const trueFalse = { ...q1, questionType: "true_false" as const, options: ["True", "False"] };
    expect(errorOf({ options: ["Yes", "No"] }, {}, { question: trueFalse, answered: true })).toBe("answeredExam");
  });

  it("refuses a new question without a prompt", () => {
    const [create] = proposalsOf({
      action: "create", contest_id: "c1", question_type: "essay", prompt: "P", score: 5,
    });
    const draft = createDraft(create, null);
    expect(proposalError(create, withForm(draft, { prompt: " \n" }), null, false)).toBe("promptRequired");
    expect(proposalError(create, draft, null, false)).toBeNull();
  });

  it("reports a question that no longer exists", () => {
    expect(errorOf({ score: 6 }, {}, { question: null })).toBe("questionMissing");
    const [removal] = proposalsOf({ action: "delete", contest_id: "c1", question_id: "q1" });
    expect(proposalError(removal, createDraft(removal, null), null, false)).toBe("questionMissing");
  });

  it("has nothing to check once every block is skipped", () => {
    const old = { ...q1, options: ["A"] };
    const [proposal] = proposalsOf(update({ score: 0 }));
    const draft = toggleSkipped(createDraft(proposal, old), "score", proposal, old);
    expect(proposalError(proposal, draft, old, true)).toBeNull();
  });
});
