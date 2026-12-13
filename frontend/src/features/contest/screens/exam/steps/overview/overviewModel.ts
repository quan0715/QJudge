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

export type EntryKey = "prepare" | "proctor" | "results";

export const ENTRIES: readonly EntryKey[] = ["prepare", "proctor", "results"];

/** Which of the three entries a step belongs to; setting questions and publishing are both preparation. */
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
  endMs: number;
};

/** The entry whose work comes next: grading, releasing and appeals all happen on the results. */
export function currentEntry(input: ExamProgress, nowMs: number): EntryKey {
  if (input.status === "draft") return "prepare";
  return nowMs < input.endMs ? "proctor" : "results";
}
