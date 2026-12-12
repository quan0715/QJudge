import type { ContestParticipant } from "@/core/entities/contest.entity";

const NEEDS_ATTENTION_STATUSES = new Set(["locked", "paused"]);

export const getParticipantDisplayName = (participant: ContestParticipant) =>
  participant.displayName || participant.username;

export const isParticipantLive = (participant: ContestParticipant) =>
  Boolean(participant.liveMonitoringOnline) || participant.connectionStatus === "live";

export const needsAttention = (participant: ContestParticipant) =>
  (participant.violationCount ?? 0) > 0 ||
  NEEDS_ATTENTION_STATUSES.has(participant.examStatus ?? "");

export const getAttentionScore = (participant: ContestParticipant) => {
  let score = 0;
  if (participant.examStatus === "locked") score += 1000;
  if (participant.examStatus === "paused") score += 700;
  score += (participant.violationCount ?? 0) * 80;
  if (participant.examStatus === "in_progress" && !isParticipantLive(participant)) score += 120;
  if (isParticipantLive(participant)) score += 20;
  return score;
};

export const sortParticipantsByAttention = (participants: ContestParticipant[]) =>
  [...participants].sort(
    (left, right) =>
      getAttentionScore(right) - getAttentionScore(left) ||
      getParticipantDisplayName(left).localeCompare(getParticipantDisplayName(right), "zh-TW"),
  );
