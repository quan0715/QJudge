import type { ContestParticipant, ContestStatus } from "@/core/entities/contest.entity";
import type { ExamStep } from "../../../../domain/examLifecycle";
import { cellKey, type ResultsData } from "../results/resultsModel";

export interface AttemptCounts {
  submitted: number;
  /** Answering, paused or locked: started and not yet handed in. */
  active: number;
  notStarted: number;
}

export function countAttempts(participants: Pick<ContestParticipant, "examStatus">[]): AttemptCounts {
  const counts: AttemptCounts = { submitted: 0, active: 0, notStarted: 0 };
  for (const { examStatus } of participants) {
    if (examStatus === "submitted") counts.submitted += 1;
    else if (examStatus === "not_started") counts.notStarted += 1;
    else counts.active += 1;
  }
  return counts;
}

export interface QuestionStack {
  id: string;
  label: string;
  rate: number | null;
  full: number;
  partial: number;
  zero: number;
  pending: number;
  unanswered: number;
  total: number;
}

/** How each question's students split by the score they earned, for one stacked bar per question. */
export function stackQuestions(data: ResultsData): QuestionStack[] {
  return data.questions.map((question) => {
    const stack: QuestionStack = {
      id: question.id, label: question.label, rate: question.counted ? question.rate : null,
      full: 0, partial: 0, zero: 0, pending: 0, unanswered: 0, total: data.students.length,
    };
    for (const student of data.students) {
      const cell = data.cells.get(cellKey(question.id, student.id));
      if (!cell?.answered) stack.unanswered += 1;
      else if (cell.pending || cell.score === null) stack.pending += 1;
      else if (cell.max > 0 && cell.score >= cell.max) stack.full += 1;
      else if (cell.score <= 0) stack.zero += 1;
      else stack.partial += 1;
    }
    return stack;
  });
}

/** Passing is 60% of the full mark, the same line as the results summary. */
export function passSummary(totals: number[], maxTotal: number): { passed: number; total: number; rate: number | null } {
  const passed = totals.filter((total) => total >= maxTotal * 0.6).length;
  return { passed, total: totals.length, rate: totals.length ? passed / totals.length : null };
}

export type EntryKey = "prepare" | "proctor" | "grade" | "results";

export const ENTRIES: readonly EntryKey[] = ["prepare", "proctor", "grade", "results"];

/** Which of the four entries a step belongs to; setting questions and publishing are both preparation. */
export function stepEntry(step: ExamStep): EntryKey {
  return step === "compose" || step === "publish" ? "prepare" : step;
}

/** The preparation entry opens on the prepare dashboard; the remaining entries map straight to their steps. */
export function entryStep(entry: EntryKey, _status?: ContestStatus): ExamStep {
  if (entry === "prepare") return "publish";
  return entry;
}

type ExamProgress = {
  status: ContestStatus;
  startMs: number;
  endMs: number;
  resultsPublished: boolean;
  /** Coding exams are graded by the judge as answers come in. */
  autoGraded: boolean;
  grading: { graded: number; pending: number } | null;
};

function gradingDone(input: ExamProgress, ended: boolean): boolean {
  if (!ended) return false;
  if (input.autoGraded) return true;
  return Boolean(input.grading && input.grading.graded + input.grading.pending > 0 && input.grading.pending === 0);
}

/** The entry whose work comes next; once the results are out the exam rests there. */
export function currentEntry(input: ExamProgress, nowMs: number): EntryKey {
  const ended = nowMs >= input.endMs;
  if (input.status === "draft") return "prepare";
  if (input.resultsPublished) return "results";
  if (!ended) return "proctor";
  return gradingDone(input, ended) ? "results" : "grade";
}

const pad = (value: number) => String(value).padStart(2, "0");
const dayOf = (date: Date) => date.getFullYear() + "/" + pad(date.getMonth() + 1) + "/" + pad(date.getDate());
const clockOf = (date: Date) => pad(date.getHours()) + ":" + pad(date.getMinutes());

/** The exam's window in plain numbers, local time; an end on the start's day shows only its clock. */
export function examWindow(startIso: string, endIso: string): { start: string; end: string } {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameDay = dayOf(start) === dayOf(end);
  return { start: dayOf(start) + " " + clockOf(start), end: sameDay ? clockOf(end) : dayOf(end) + " " + clockOf(end) };
}
