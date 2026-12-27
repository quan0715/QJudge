import type { CopilotMessage, CopilotToolPart } from "@copilot";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import {
  getExamPublishIssueItems,
  type ExamPublishIssueItem,
  type ExamPublishIssueKind,
} from "@/features/contest/domain/examPublishIssues";
import { parseOutput, resultsIn } from "./decisionResults";
import { isRecord, isText } from "./proposals";

const FIELDS = ["question_type", "prompt", "options", "correct_answer", "explanation", "score"] as const;

export type QuestionField = (typeof FIELDS)[number];

export interface WorkspaceFinding {
  questionId: string;
  field: QuestionField;
  message: string;
}

/** An exam the agent showed. `findings` is null when it did not check anything, and empty when it found nothing. */
export interface WorkspaceView {
  workbench?: "exam" | "paper";
  toolCallId: string;
  contestId: string;
  questionId: string | null;
  shownAt: string;
  findings: WorkspaceFinding[] | null;
}

/** What still needs the teacher: reported by the agent, or found by the program's own publish checks. */
export type OpenFinding =
  | ({ source: "agent" } & WorkspaceFinding)
  | { source: "check"; questionId: string; field: QuestionField; checkKind: ExamPublishIssueKind };

const CHECK_FIELDS: Record<ExamPublishIssueItem["field"], QuestionField> = {
  answer: "correct_answer",
  prompt: "prompt",
  options: "options",
};

function readFindings(value: unknown): WorkspaceFinding[] | null {
  if (!Array.isArray(value)) return null;
  const findings = value.flatMap((item): WorkspaceFinding[] => {
    if (!isRecord(item) || !isText(item.question_id) || !isText(item.message)) return [];
    const field = FIELDS.find((name) => name === item.field);
    return field ? [{ questionId: item.question_id, field, message: item.message }] : [];
  });
  // Findings that cannot be read are not the same as no findings.
  return findings.length === 0 && value.length > 0 ? null : findings;
}

function readView({ toolCallId, output }: CopilotToolPart): WorkspaceView[] {
  const result = parseOutput(output);
  if (!isRecord(result) || !isRecord(result.workspace)) return [];
  const { contest_id, question_id, shown_at, findings, workbench } = result.workspace;
  if (!isText(contest_id) || !isText(shown_at) || Number.isNaN(Date.parse(shown_at))) return [];
  return [
    {
      toolCallId,
      ...(workbench === "exam" && { workbench }),
      contestId: contest_id,
      questionId: isText(question_id) ? question_id : null,
      shownAt: shown_at,
      findings: readFindings(findings),
    },
  ];
}

/** Only completed, identifiable writes open settings. Tool failures can also be output-ready. */
function writtenExam(part: CopilotToolPart, createdAt: Date): WorkspaceView[] {
  if (!isRecord(part.input)) return [];
  const { action, contest_id } = part.input;
  if (action !== "create" && action !== "update") return [];
  const rows = resultsIn(part.output);
  if (rows.some((row) => row.error || row.is_error)) return [];
  const row = rows.find((item) => action === "create"
    ? item.contest_status === "draft" && isText(item.contest_id)
    : isText(item.id) && item.id === contest_id);
  const id = action === "create" ? row?.contest_id : row?.id;
  return isText(id) ? [{
    toolCallId: part.toolCallId, workbench: "exam", contestId: id,
    questionId: null, findings: null, shownAt: createdAt.toISOString(),
  }] : [];
}

/** What the agent showed, oldest first. What its subagents called is not meant for the teacher. */
export function readWorkspaceViews(messages: readonly CopilotMessage[]): WorkspaceView[] {
  return messages.flatMap(({ parts, createdAt }) =>
    parts.flatMap((part) => {
      if (part.type !== "tool" || part.parentToolCallId || part.state !== "output-ready") return [];
      if (part.toolName === "qjudge_contest_manager") return writtenExam(part, createdAt);
      return part.toolName === "show_in_workspace" ? readView(part) : [];
    }),
  );
}

/** The last time the agent reported on this exam; only showing it again does not count. */
export function latestCheck(views: readonly WorkspaceView[], contestId: string): WorkspaceView | null {
  return views.filter((view) => view.contestId === contestId && view.findings !== null).at(-1) ?? null;
}

/** In the order of the paper. What the agent said about a question no longer holds once that is saved again. */
export function openFindings(
  views: readonly WorkspaceView[],
  contestId: string,
  questions: readonly ExamQuestion[],
): OpenFinding[] {
  const check = latestCheck(views, contestId);
  const issues = getExamPublishIssueItems([...questions]);
  return questions.flatMap(({ id, updatedAt }): OpenFinding[] => {
    const reported = check?.findings?.filter(({ questionId }) => questionId === id) ?? [];
    const savedSince = check !== null && Date.parse(updatedAt) > Date.parse(check.shownAt);
    return [
      ...(savedSince ? [] : reported.map((finding) => ({ source: "agent" as const, ...finding }))),
      ...issues
        .filter(({ questionId }) => questionId === id)
        .map(({ kind, field }) => ({
          source: "check" as const,
          questionId: id,
          field: CHECK_FIELDS[field],
          checkKind: kind,
        })),
    ];
  });
}
