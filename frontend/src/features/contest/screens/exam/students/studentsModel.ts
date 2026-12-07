import { CheckmarkOutline, CloseFilled, Time } from "@carbon/icons-react";
import type { ParticipantDashboard } from "@/core/entities/contest.entity";
import type { StatusSpec } from "@/shared/ui/kit";

/** The students on either side of one, in the order of the list the drawer was opened from. */
export function studentNeighbours(order: readonly string[], id: string): { previous: string | null; next: string | null } {
  const index = order.indexOf(id);
  if (index < 0) return { previous: null, next: null };
  return { previous: order[index - 1] ?? null, next: order[index + 1] ?? null };
}

/** How one answer turned out; "void" is a question taken out of the total. */
export type CaseTone = "full" | "partial" | "zero" | "pending" | "blank" | "void";
export type AnswerFilter = "all" | "lost" | "ungraded";

/** Each outcome on the shared status palette, with the icon that tells partial and zero apart at a glance. */
export const CASE_STATUS: Record<CaseTone, StatusSpec> = {
  full: { tone: "success" },
  partial: { tone: "warning", icon: CheckmarkOutline },
  zero: { tone: "danger", icon: CloseFilled },
  pending: { tone: "accent", icon: Time },
  blank: { tone: "neutral" },
  void: { tone: "neutral" },
};

export interface CaseItem {
  id: string;
  label: string;
  tone: CaseTone;
  score: number | null;
  max: number;
}

const PAPER_TONES: Record<string, CaseTone> = {
  correct: "full", full_marks: "full", partial: "partial", incorrect: "zero",
  pending: "pending", missing: "blank", excluded: "void", redistribute: "void",
};

export function caseItems(dashboard: ParticipantDashboard): CaseItem[] {
  const report = dashboard.report;
  if ("questionDetails" in report) {
    return report.questionDetails.map((question) => ({
      id: question.questionId,
      label: question.questionLabel ?? String(question.index),
      tone: PAPER_TONES[question.status.code] ?? "zero",
      score: question.score,
      max: question.maxScore,
    }));
  }
  return report.problemDetails.map((problem) => ({
    id: problem.problemId,
    label: problem.label,
    tone: problem.tries === 0 ? "blank" : problem.score >= problem.maxScore ? "full" : problem.score > 0 ? "partial" : "zero",
    score: problem.score,
    max: problem.maxScore,
  }));
}

export function itemsFor(items: CaseItem[], filter: AnswerFilter): CaseItem[] {
  if (filter === "lost") return items.filter((item) => item.tone === "partial" || item.tone === "zero" || item.tone === "blank");
  if (filter === "ungraded") return items.filter((item) => item.tone === "pending");
  return items;
}
