import type { ContestParticipant, ContestStatus } from "@/core/entities/contest.entity";
import type { ExamStep } from "../../../../domain/examLifecycle";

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
