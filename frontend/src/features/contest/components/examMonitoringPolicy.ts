import type { ExamStatusType } from "@/core/entities/contest.entity";

export const isIntegrityAttemptActive = (status?: ExamStatusType) =>
  status === "in_progress" || status === "paused" || status === "locked";

/**
 * The Backend is the authority for whether it will accept integrity batches.
 * Keep the frozen policy/run available while a browser is carrying a stale
 * submitted attempt so a permitted rejoin can resume the same run.
 */
export const requiresAnticheatPolicyConfig = (
  cheatDetectionEnabled: boolean,
): boolean => cheatDetectionEnabled;
