import type { CopilotApprovalDecision, CopilotApprovalRequest } from "@copilot";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import {
  isRecord,
  isToolText,
  proposalError,
  readQuestionFields,
  requiredGradesActions,
  sameValue,
  savedText,
  submittedFields,
  toToolAnswer,
  type Proposal,
  type ProposalDraft,
} from "./proposals";

type Args = Record<string, unknown>;

/** Unicode characters, which is how the server counts. */
const MAX_MESSAGE_LENGTH = 10_000;

export const isMessageTooLong = (message: string): boolean => [...message].length > MAX_MESSAGE_LENGTH;

const reject = (message?: string): CopilotApprovalDecision =>
  message?.trim() ? { type: "reject", message } : { type: "reject" };

/** The server compares these with the request, so a null has to stay a null. */
const targetsOf = (args: Args): Args =>
  Object.fromEntries(
    ["action", "contest_id", "question_id", "mode", "expected_revision"]
      .filter((key) => key in args)
      .map((key) => [key, args[key]]),
  );

/** Whether running `raw` unchanged stores the same as `final`. */
function sameArgs(raw: Args, final: Args, questionType: unknown): boolean {
  const given = Object.keys(raw).filter((key) => raw[key] != null);
  const wanted = Object.keys(final).filter((key) => final[key] != null);
  const stored = (key: string, value: unknown) => {
    if (key === "correct_answer") return toToolAnswer(questionType, value);
    return isToolText(key) && typeof value === "string" ? savedText(value) : value;
  };
  return (
    given.length === wanted.length &&
    given.every((key) => sameValue(stored(key, raw[key]), stored(key, final[key])))
  );
}

function sameBatch(raw: Args, items: Args[]): boolean {
  const before = raw.items as Args[];
  return (
    before.length === items.length &&
    before.every((item, index) => sameArgs(item, items[index], items[index].question_type))
  );
}

/**
 * One decision per action, in request order. `drafts` and `originals` are keyed
 * by `Proposal.key`. Check `proposalError` first: a proposal that still has one
 * is never applied here and counts as undecided.
 */
export function buildDecisions({
  request,
  proposals,
  drafts,
  originals,
  answered,
  message,
}: {
  request: CopilotApprovalRequest;
  proposals: Proposal[];
  drafts: Record<string, ProposalDraft>;
  originals: Record<string, ExamQuestion | null>;
  answered: boolean;
  message?: string;
}): { decisions: CopilotApprovalDecision[]; undeliveredMessage: string | null } {
  const comment = message?.trim() ? message : null;
  const attachable = comment !== null && !isMessageTooLong(comment) ? comment : undefined;
  let delivered = false;

  const decisions = request.actions.map(({ arguments: raw = {} }, index) => {
    const own = proposals.filter((proposal) => proposal.actionIndex === index);
    const applied: { proposal: Proposal; fields: Args }[] = [];
    let undecided = own.length === 0;

    for (const proposal of own) {
      const draft = drafts[proposal.key];
      const original = originals[proposal.key] ?? null;
      if (draft?.verdict === "decline") continue;
      if (!draft?.verdict || proposalError(proposal, draft, original, answered)) {
        undecided = true;
        continue;
      }
      const fields = proposal.kind === "delete" ? {} : submittedFields(proposal, draft, original);
      // Skipping every block leaves nothing to write.
      if (proposal.kind === "delete" || Object.keys(fields).length > 0)
        applied.push({ proposal, fields });
    }

    if (applied.length === 0) {
      if (!undecided) return reject();
      delivered ||= attachable !== undefined;
      return reject(attachable);
    }
    if (raw.action === "batch_create") {
      const items = applied.map(({ fields }) => fields);
      return sameBatch(raw, items)
        ? ({ type: "approve" } as const)
        : ({ type: "edit", args: { ...targetsOf(raw), items } } as const);
    }

    const [{ proposal, fields }] = applied;
    if (proposal.kind === "delete") return { type: "approve" } as const;
    const original = originals[proposal.key] ?? null;
    const { form, gradesAction } = drafts[proposal.key];
    const args: Args = { ...targetsOf(raw), ...fields };
    if (original && gradesAction && requiredGradesActions(original, form, answered).length > 0)
      args.existing_grades_action = gradesAction;
    // A handling the agent filled in never equals the teacher's: the server
    // takes such a call only as an edit.
    return raw.existing_grades_action == null && sameArgs(raw, args, form.questionType)
      ? ({ type: "approve" } as const)
      : ({ type: "edit", args } as const);
  });

  return { decisions, undeliveredMessage: delivered ? null : comment };
}

/** The same update without the handling of existing grades that the agent filled in. */
function withoutGradesAction(raw: Args): CopilotApprovalDecision {
  const fields = readQuestionFields(raw);
  const sendable =
    fields !== null &&
    Object.keys(fields).length > 0 &&
    raw.mode !== "overwrite" &&
    (fields.score === undefined ||
      (Number.isSafeInteger(fields.score) && (fields.score as number) > 0));
  // The server would refuse the whole round over this one action, and the tool
  // could not have run it either.
  return sendable ? { type: "edit", args: { ...targetsOf(raw), ...fields } } : reject();
}

/** Decisions for the generic confirmation card: one answer for every action. */
export function buildCardDecisions(
  request: CopilotApprovalRequest,
  verdict: "approve" | "reject",
  message?: string,
): CopilotApprovalDecision[] {
  if (verdict === "reject") {
    const comment = message && [...message].slice(0, MAX_MESSAGE_LENGTH).join("");
    return request.actions.map(() => reject(comment));
  }
  return request.actions.map(({ name, arguments: raw }) =>
    name === "qjudge_exam" &&
    isRecord(raw) &&
    raw.action === "update" &&
    raw.existing_grades_action != null
      ? withoutGradesAction(raw)
      : { type: "approve" },
  );
}

/**
 * `buildCardDecisions` with what the teacher has to be told: a comment that
 * does not go along, and the places of approved actions that cannot run.
 */
export function answerCard(
  request: CopilotApprovalRequest,
  verdict: "approve" | "reject",
  message?: string,
): { decisions: CopilotApprovalDecision[]; undeliveredMessage: string | null; leftOut: number[] } {
  const comment = message?.trim() ? message : null;
  const delivered = verdict === "reject" && comment !== null && !isMessageTooLong(comment);
  const decisions = buildCardDecisions(request, verdict, delivered ? comment : undefined);
  return {
    decisions,
    undeliveredMessage: delivered ? null : comment,
    leftOut:
      verdict === "approve"
        ? decisions.flatMap(({ type }, index) => (type === "reject" ? [index] : []))
        : [],
  };
}
