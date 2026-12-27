import { describe, expect, it } from "vitest";
import type { CopilotApprovalDecision, CopilotApprovalRequest } from "@copilot";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import { questionFixture } from "@/features/contest/screens/settings/workbench/edit/workbenchEdit.fixture";
import {
  createDraft,
  proposalError,
  readPendingRequest,
  toggleSkipped,
  type Proposal,
  type ProposalBlock,
  type ProposalDraft,
} from "./proposals";
import { answerCard, buildCardDecisions, buildDecisions } from "./reviewDecisions";

const q1 = questionFixture("q1", { score: 10, options: ["A", "B"], correctAnswer: 0 });
const target = { action: "update", contest_id: "c1", question_id: "q1" };
const update = (fields: Record<string, unknown>) => ({ ...target, ...fields });
const requestOf = (...args: Record<string, unknown>[]): CopilotApprovalRequest => ({
  actions: args.map((item) => ({ name: "qjudge_exam", arguments: item })),
  allowedDecisions: ["approve", "reject"],
});

interface Choice {
  verdict?: ProposalDraft["verdict"];
  form?: Partial<ProposalDraft["form"]>;
  skip?: ProposalBlock[];
  gradesAction?: ProposalDraft["gradesAction"];
}

/** Plays the teacher: one choice per proposal, applied to the drafts the screen would hold. */
function decide(
  request: CopilotApprovalRequest,
  choices: Choice[],
  {
    message,
    answered = false,
    question = q1,
  }: { message?: string; answered?: boolean; question?: ExamQuestion | null } = {},
) {
  const pending = readPendingRequest(request);
  if (pending.kind !== "workspace") throw new Error("expected a workspace request");
  const drafts: Record<string, ProposalDraft> = {};
  const originals: Record<string, ExamQuestion | null> = {};
  pending.proposals.forEach((proposal: Proposal, index) => {
    const original =
      proposal.kind === "create" || !question ? null : { ...question, id: proposal.questionId! };
    const { verdict = "apply", form, skip = [], gradesAction = null } = choices[index] ?? {};
    let draft = createDraft(proposal, original);
    for (const block of skip) draft = toggleSkipped(draft, block, proposal, original!);
    drafts[proposal.key] = { ...draft, form: { ...draft.form, ...form }, verdict, gradesAction };
    originals[proposal.key] = original;
  });
  return buildDecisions({
    request, proposals: pending.proposals, drafts, originals, answered, message,
  });
}
const edit = (args: Record<string, unknown>): CopilotApprovalDecision => ({ type: "edit", args });

describe("buildDecisions for one question", () => {
  it("keeps the immutable revision from a background question edit", () => {
    const request = requestOf(update({ score: 6, expected_revision: "rev-2" }));
    expect(decide(request, [{}]).decisions).toEqual([{ type: "approve" }]);
    expect(decide(request, [{ form: { score: "5" } }]).decisions).toEqual([
      edit(update({ score: 5, expected_revision: "rev-2" })),
    ]);
  });

  it("approves a proposal applied as it is", () => {
    expect(decide(requestOf(update({ score: 6 })), [{}])).toEqual({
      decisions: [{ type: "approve" }],
      undeliveredMessage: null,
    });
  });

  it("sends the value the teacher typed and leaves out a skipped block", () => {
    const request = requestOf(update({ score: 6, prompt: "New" }));
    expect(decide(request, [{ form: { score: "5" }, skip: ["prompt"] }]).decisions).toEqual([
      edit(update({ score: 5 })),
    ]);
  });

  it("skips the options together with the answer", () => {
    const request = requestOf(update({ options: ["A", "B", "C"], correct_answer: 2, score: 6 }));
    expect(decide(request, [{ skip: ["answer"] }]).decisions).toEqual([edit(update({ score: 6 }))]);
  });

  it("rejects when every block is skipped", () => {
    expect(decide(requestOf(update({ score: 6 })), [{ skip: ["score"] }]).decisions).toEqual([
      { type: "reject" },
    ]);
  });

  it("adds a block only the teacher changed", () => {
    const request = requestOf(update({ score: 6 }));
    expect(decide(request, [{ form: { explanation: "Why", singleAnswerIndex: "1" } }]).decisions).toEqual([
      edit(update({ score: 6, explanation: "Why", correct_answer: 1 })),
    ]);
  });

  it("sends what the teacher typed into a block after skipping it", () => {
    const request = requestOf(update({ score: 6, prompt: "New" }));
    expect(decide(request, [{ skip: ["prompt"], form: { prompt: "Mine" } }]).decisions).toEqual([
      edit(update({ score: 6, prompt: "Mine" })),
    ]);
  });

  it("can clear an explanation", () => {
    const question = { ...q1, explanation: "Old" };
    const request = requestOf(update({ explanation: "New" }));
    expect(decide(request, [{ form: { explanation: "" } }], { question }).decisions).toEqual([
      edit(update({ explanation: "" })),
    ]);
  });

  it("keeps the proposed text of a question whose reference answer is a document", () => {
    const question = {
      ...q1, questionType: "essay" as const, options: [], correctAnswer: null, answerFormat: "open_document" as const,
    };
    expect(decide(requestOf(update({ explanation: "New" })), [{}], { question }).decisions).toEqual([
      { type: "approve" },
    ]);
  });

  it.each(["1", 1])("approves the answer index %j as it is", (answer) => {
    expect(decide(requestOf(update({ correct_answer: answer })), [{}]).decisions).toEqual([{ type: "approve" }]);
  });

  it("sends a score written as text as a number", () => {
    expect(decide(requestOf(update({ score: "6" })), [{}]).decisions).toEqual([edit(update({ score: 6 }))]);
  });

  it("ignores fields given as null but keeps null targets the server compares", () => {
    const args = update({ score: 6, prompt: null, items: null, mode: null });
    expect(decide(requestOf(args), [{}]).decisions).toEqual([{ type: "approve" }]);
    expect(decide(requestOf(args), [{ form: { score: "5" } }]).decisions).toEqual([
      edit(update({ score: 5, mode: null })),
    ]);
  });

  it("clears the options when the proposal turns a choice question into a written one", () => {
    const request = requestOf(update({ question_type: "essay", correct_answer: "Because" }));
    expect(decide(request, [{}]).decisions).toEqual([
      edit(update({ question_type: "essay", correct_answer: "Because", options: [] })),
    ]);
  });
});

describe("buildDecisions and existing grades", () => {
  const request = requestOf(update({ score: 6, existing_grades_action: "keep" }));

  it("never keeps the handling the agent filled in", () => {
    expect(decide(request, [{}]).decisions).toEqual([edit(update({ score: 6 }))]);
  });

  it("sends the teacher's choice", () => {
    expect(decide(request, [{ gradesAction: "regrade" }], { answered: true }).decisions).toEqual([
      edit(update({ score: 6, existing_grades_action: "regrade" })),
    ]);
    expect(
      decide(requestOf(update({ score: 6 })), [{ gradesAction: "regrade" }], { answered: true }).decisions,
    ).toEqual([edit(update({ score: 6, existing_grades_action: "regrade" }))]);
  });

  it("drops a choice that the final values no longer need", () => {
    expect(
      decide(
        requestOf(update({ score: 6, prompt: "New" })),
        [{ skip: ["score"], gradesAction: "regrade" }],
        { answered: true },
      ).decisions,
    ).toEqual([edit(update({ prompt: "New" }))]);
  });

  it("approves when the agent left the handling empty", () => {
    expect(
      decide(requestOf(update({ score: 6, existing_grades_action: null })), [{}]).decisions,
    ).toEqual([{ type: "approve" }]);
  });
});

describe("fields nobody proposed or edited", () => {
  const written = { questionType: "short_answer" as const, options: [] };
  // Stored values that the tool, the form or the payload would convert.
  const stored: [string, Partial<ExamQuestion>][] = [
    ["a literal backslash-n in the prompt", { prompt: 'What does printf("Hi\\n") print?' }],
    ["a literal backslash-n in the explanation", { explanation: 'use "\\n"' }],
    ["a literal backslash-n beside a real line break", { prompt: 'a\nprintf("\\n")' }],
    ["a string index", { correctAnswer: "1" }],
    ["string indexes", { questionType: "multiple_choice", correctAnswer: ["0", "1"] }],
    ["surrounding spaces", { prompt: " P ", explanation: "\nE ", options: [" A", "B "] }],
    ["no answer", { correctAnswer: null }],
    ["an answer outside the options", { correctAnswer: 7 }],
    ["a boolean answer", { questionType: "true_false", options: ["True", "False"], correctAnswer: true }],
    ["true/false without options", { questionType: "true_false", options: [], correctAnswer: 1 }],
    ["several answers", { questionType: "multiple_choice", options: ["A", "B", "C"], correctAnswer: [2, 0] }],
    ["repeated answers", { questionType: "multiple_choice", correctAnswer: [0, 0] }],
    ["a written answer with spaces and a literal backslash-n", { ...written, correctAnswer: ' "\\n" ' }],
    ["a written answer stored as a number", { ...written, correctAnswer: 7 }],
    ["a written answer stored as a list", { ...written, questionType: "essay", correctAnswer: ["a", "b"] }],
    ["leftover options on a written question", { ...written, options: ["A", "B"], correctAnswer: "x" }],
    ["a document answer", { ...written, correctAnswer: null, explanation: "E", answerFormat: "open_document" }],
  ];
  const proposed: [ProposalBlock, Record<string, unknown>][] = [
    ["score", { score: 6 }],
    ["prompt", { prompt: "New" }],
    ["explanation", { explanation: "Why" }],
  ];

  describe.each(stored)("stored: %s", (_name, overrides) => {
    const question = { ...q1, ...overrides };

    it.each(proposed)("stay out of a decision about the %s", (_block, fields) => {
      expect(decide(requestOf(update(fields)), [{}], { question }).decisions).toEqual([{ type: "approve" }]);
      // As an edit, where the fields are written out.
      const handled = update({ ...fields, existing_grades_action: "keep" });
      expect(decide(requestOf(handled), [{}], { question }).decisions).toEqual([edit(update(fields))]);
    });

    it.each(proposed)("are not written when the %s is skipped", (block, fields) => {
      expect(decide(requestOf(update(fields)), [{ skip: [block] }], { question }).decisions).toEqual([
        { type: "reject" },
      ]);
    });

    it("do not ask for a grade handling when only the wording changes", () => {
      const pending = readPendingRequest(requestOf(update({ prompt: "New" })));
      if (pending.kind !== "workspace") throw new Error("expected a workspace request");
      const [proposal] = pending.proposals;
      expect(proposalError(proposal, createDraft(proposal, question), question, true)).toBeNull();
    });
  });

  it.each<[string, Partial<ExamQuestion>, string, Record<string, unknown>]>([
    ["choice to essay", {}, "essay", { options: [] }],
    ["short answer to essay", { ...written, correctAnswer: ["a"] }, "essay", {}],
    // The server takes true/false only with exactly two options.
    ["three options to true/false", { options: ["A", "B", "C"] }, "true_false", { options: ["A", "B"] }],
  ])("only adds options when the type changes: %s", (_name, overrides, type, extra) => {
    const handled = update({ question_type: type, existing_grades_action: "keep" });
    expect(decide(requestOf(handled), [{}], { question: { ...q1, ...overrides } }).decisions).toEqual([
      edit(update({ question_type: type, ...extra })),
    ]);
  });
});

describe("text the tool would convert", () => {
  const literal = 'What does printf("Hi\\n") print?';
  const question = { ...q1, prompt: literal, explanation: 'use "\\n"' };

  it("protects a literal backslash-n with a line break that is trimmed on save", () => {
    const form = { prompt: `${literal} Why?`, explanation: 'use "\\n" twice' };
    expect(decide(requestOf(update({ score: 6 })), [{ form }], { question }).decisions).toEqual([
      edit(update({ score: 6, prompt: `${literal} Why?\n`, explanation: 'use "\\n" twice\n' })),
    ]);
  });

  it("does not add one when the text has a line break already or no literal", () => {
    const form = { prompt: `a\n${literal}`, explanation: "plain" };
    expect(decide(requestOf(update({ score: 6 })), [{ form }], { question }).decisions).toEqual([
      edit(update({ score: 6, ...form })),
    ]);
  });

  it("does not touch options and written answers, which the tool leaves alone", () => {
    const options = ['"\\n"', "B"];
    expect(decide(requestOf(update({ score: 6 })), [{ form: { options } }]).decisions).toEqual([
      edit(update({ score: 6, options })),
    ]);
    const short = { ...q1, questionType: "short_answer" as const, options: [], correctAnswer: "x" };
    expect(
      decide(requestOf(update({ score: 6 })), [{ form: { shortAnswer: '"\\n"' } }], { question: short }).decisions,
    ).toEqual([edit(update({ score: 6, correct_answer: '"\\n"' }))]);
  });

  it.each([`${literal}\n`, "a\\nb", " New "])("approves the untouched prompt %j", (prompt) => {
    expect(decide(requestOf(update({ prompt })), [{}]).decisions).toEqual([{ type: "approve" }]);
    const items = [{ question_type: "essay", prompt, score: 5 }];
    const batch = requestOf({ action: "batch_create", contest_id: "c1", items });
    expect(decide(batch, [{}]).decisions).toEqual([{ type: "approve" }]);
  });

  it("keeps a proposed literal when another field turns the proposal into an edit", () => {
    const request = requestOf(update({ prompt: `${literal}\n`, score: 6 }));
    expect(decide(request, [{ form: { score: "5" } }]).decisions).toEqual([
      edit(update({ prompt: `${literal}\n`, score: 5 })),
    ]);
  });

  it("sends the literal when the teacher undoes the conversion that was shown", () => {
    const request = requestOf(update({ prompt: literal }));
    expect(decide(request, [{ form: { prompt: literal } }]).decisions).toEqual([
      edit(update({ prompt: `${literal}\n` })),
    ]);
  });
});

describe("buildDecisions for several questions", () => {
  const three = requestOf(
    update({ score: 6 }),
    { ...update({ score: 6 }), question_id: "q2" },
    { ...update({ score: 6 }), question_id: "q3" },
  );
  const comment = "配分都改成 5";

  it("attaches the comment to what is still undecided", () => {
    expect(decide(three, [{}, { verdict: "decline" }, { verdict: null }], { message: comment })).toEqual({
      decisions: [{ type: "approve" }, { type: "reject" }, { type: "reject", message: comment }],
      undeliveredMessage: null,
    });
  });

  it("does not blame a declined question for a comment on the others", () => {
    expect(decide(three, [{}, { verdict: "decline" }, {}], { message: comment })).toEqual({
      decisions: [{ type: "approve" }, { type: "reject" }, { type: "approve" }],
      undeliveredMessage: comment,
    });
  });

  it("rejects undecided questions even without a comment", () => {
    expect(decide(three, [{}, { verdict: null }, {}], { message: "  " })).toEqual({
      decisions: [{ type: "approve" }, { type: "reject" }, { type: "approve" }],
      undeliveredMessage: null,
    });
  });

  it("does not attach a comment longer than the server accepts", () => {
    const longest = "😀".repeat(10_000);
    expect(decide(three, [{}, {}, { verdict: null }], { message: longest })).toEqual({
      decisions: [{ type: "approve" }, { type: "approve" }, { type: "reject", message: longest }],
      undeliveredMessage: null,
    });
    expect(decide(three, [{}, {}, { verdict: null }], { message: `${longest}!` })).toEqual({
      decisions: [{ type: "approve" }, { type: "approve" }, { type: "reject" }],
      undeliveredMessage: `${longest}!`,
    });
  });

  it("never applies a proposal that still has an error", () => {
    expect(decide(three, [{ form: { score: "2.5" } }, {}, {}]).decisions).toEqual([
      { type: "reject" }, { type: "approve" }, { type: "approve" },
    ]);
    expect(decide(requestOf(update({ score: 6 })), [{}], { answered: true }).decisions).toEqual([{ type: "reject" }]);
    expect(decide(requestOf(update({ score: 6 })), [{}], { question: null }).decisions).toEqual([{ type: "reject" }]);
  });

  it("rejects an action that has no draft", () => {
    const pending = readPendingRequest(three);
    expect(
      buildDecisions({
        request: three,
        proposals: pending.kind === "workspace" ? pending.proposals : [],
        drafts: {}, originals: {}, answered: false,
      }).decisions,
    ).toEqual([{ type: "reject" }, { type: "reject" }, { type: "reject" }]);
  });

  it("approves or rejects a removal", () => {
    const removal = requestOf({ action: "delete", contest_id: "c1", question_id: "q1" });
    expect(decide(removal, [{}]).decisions).toEqual([{ type: "approve" }]);
    expect(decide(removal, [{ verdict: "decline" }]).decisions).toEqual([{ type: "reject" }]);
    expect(decide(removal, [{}], { answered: true }).decisions).toEqual([{ type: "reject" }]);
  });
});

describe("buildDecisions for new questions", () => {
  const first = { question_type: "essay", prompt: "First", score: 5 };
  const second = { question_type: "single_choice", prompt: "Second", score: 5, options: ["A", "B"], correct_answer: "1" };
  const batchArgs = { action: "batch_create", contest_id: "c1", mode: "append", items: [first, second] };
  const batch = requestOf(batchArgs);

  it("approves a batch applied as it is", () => {
    expect(decide(batch, [{}, {}]).decisions).toEqual([{ type: "approve" }]);
  });

  it("keeps only the applied questions and hands the comment back", () => {
    expect(decide(batch, [{}, { verdict: null }], { message: "Harder" })).toEqual({
      decisions: [edit({ ...batchArgs, items: [first] })],
      undeliveredMessage: "Harder",
    });
    expect(decide(batch, [{ verdict: "decline" }, { form: { score: "3" } }])).toEqual({
      decisions: [edit({ ...batchArgs, items: [{ ...second, score: 3, correct_answer: 1 }] })],
      undeliveredMessage: null,
    });
  });

  it("rejects a batch without an applied question", () => {
    expect(decide(batch, [{ verdict: "decline" }, { verdict: null }], { message: "Harder" })).toEqual({
      decisions: [{ type: "reject", message: "Harder" }],
      undeliveredMessage: null,
    });
    expect(decide(batch, [{ verdict: "decline" }, { verdict: "decline" }]).decisions).toEqual([{ type: "reject" }]);
  });

  it("approves or edits a single new question", () => {
    const args = { action: "create", contest_id: "c1", ...second };
    expect(decide(requestOf(args), [{}]).decisions).toEqual([{ type: "approve" }]);
    expect(decide(requestOf(args), [{ form: { prompt: "Mine" } }]).decisions).toEqual([
      edit({ ...args, prompt: "Mine", correct_answer: 1 }),
    ]);
  });

  it("writes down the defaults the teacher was shown", () => {
    const args = { action: "create", contest_id: "c1", question_type: "true_false", prompt: "P" };
    expect(decide(requestOf(args), [{}]).decisions).toEqual([
      edit({ ...args, score: 1, options: ["True", "False"] }),
    ]);
  });
});

describe("buildCardDecisions", () => {
  const grading = { name: "qjudge_grading", arguments: { action: "grade", existing_grades_action: "keep" } };
  const withGrades = update({ score: 6, existing_grades_action: "keep" });

  it("removes the handling the agent filled in and approves the rest", () => {
    const request = requestOf(withGrades, update({ score: 6, existing_grades_action: null }), {
      action: "import_from_bank", contest_id: "c1", items: [{ question_id: "q1" }],
    });
    request.actions.push(grading, { name: "qjudge_appeals" });
    expect(buildCardDecisions(request, "approve", "ignored")).toEqual([
      edit(update({ score: 6 })),
      { type: "approve" },
      { type: "approve" },
      { type: "approve" },
      { type: "approve" },
    ]);
  });

  it("sends values the server accepts in an edit", () => {
    const args = { ...withGrades, score: "6", prompt: null, mode: null, order: 3 };
    expect(buildCardDecisions(requestOf(args), "approve")).toEqual([edit(update({ score: 6, mode: null }))]);
  });

  it.each([
    ["nothing to change", update({ existing_grades_action: "keep" })],
    ["a score of zero", { ...withGrades, score: 0 }],
    ["an unreadable value", { ...withGrades, prompt: { text: "P" } }],
    ["an overwrite mode", { ...withGrades, mode: "overwrite" }],
  ])("rejects an update that can be neither approved nor edited: %s", (_name, args) => {
    expect(buildCardDecisions(requestOf(args), "approve")).toEqual([{ type: "reject" }]);
  });

  it("rejects every action, with the comment when there is one", () => {
    const request = requestOf(withGrades, update({ score: 6 }));
    expect(buildCardDecisions(request, "reject")).toEqual([{ type: "reject" }, { type: "reject" }]);
    expect(buildCardDecisions(request, "reject", " ")).toEqual([{ type: "reject" }, { type: "reject" }]);
    expect(buildCardDecisions(request, "reject", "No")).toEqual([
      { type: "reject", message: "No" },
      { type: "reject", message: "No" },
    ]);
  });

  it("cuts a comment to what the server accepts", () => {
    const [decision] = buildCardDecisions(requestOf(withGrades), "reject", "😀".repeat(10_001));
    expect(decision).toEqual({ type: "reject", message: "😀".repeat(10_000) });
  });
});

describe("answerCard", () => {
  const plain = update({ score: 6 });
  const unreadable = update({ prompt: { text: "P" }, existing_grades_action: "keep" });

  it("tells which approved actions are left out", () => {
    expect(answerCard(requestOf(plain, unreadable), "approve")).toEqual({
      decisions: [{ type: "approve" }, { type: "reject" }],
      undeliveredMessage: null,
      leftOut: [1],
    });
  });

  it("leaves nothing out of a rejection and sends the comment with it", () => {
    expect(answerCard(requestOf(plain, unreadable), "reject", "No")).toEqual({
      decisions: [{ type: "reject", message: "No" }, { type: "reject", message: "No" }],
      undeliveredMessage: null,
      leftOut: [],
    });
  });

  it("hands back a comment that is too long instead of cutting it", () => {
    const comment = "😀".repeat(10_001);
    expect(answerCard(requestOf(plain), "reject", comment)).toEqual({
      decisions: [{ type: "reject" }],
      undeliveredMessage: comment,
      leftOut: [],
    });
  });

  it("hands back a comment typed with an approval", () => {
    expect(answerCard(requestOf(plain), "approve", "And then?").undeliveredMessage).toBe("And then?");
  });
});
