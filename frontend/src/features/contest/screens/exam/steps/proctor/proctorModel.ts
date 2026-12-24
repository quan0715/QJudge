import type { ContestDetail, ContestParticipant, ContestType } from "@/core/entities/contest.entity";
import {
  getParticipantDisplayName,
  isParticipantLive,
  needsAttention,
  sortParticipantsByAttention,
} from "@/features/contest/domain/participantRoster";

export type ProctorPhase = "upcoming" | "running" | "ended";
export type ProctorViewMode = "roster" | "events" | "submissions" | "patrol";
export type ProctorRosterFilter =
  | "all"
  | "in_progress"
  | "submitted"
  | "locked"
  | "not_started"
  | "confirmed" | "missing" | "pending" | "checkedOut"
  | "flagged";

export interface ProctorOverview {
  phase: ProctorPhase;
  total: number;
  inProgress: number;
  submitted: number;
  locked: number;
  notStarted: number;
  enteredCount: number;
  onlineCount: number;
  flaggedCount: number;
  totalViolations: number;
}

export function isProctorLiveMode(params: URLSearchParams): boolean {
  return params.get("mode") === "live" || params.get("monitor") === "1";
}

export function resolveProctorView(params: URLSearchParams, contestType?: ContestType, patrolEnabled = false): ProctorViewMode {
  // Questions and announcements are hidden for now (#515); their old links land on the roster.
  const view = params.get("view");
  if (view === "events") return "events";
  // A coding exam's submissions come in while it runs, so proctoring shows them too.
  if (patrolEnabled && view === "patrol") return view;
  if (contestType === "coding" && view === "submissions") return view;
  return "roster";
}

export function resolveProctorPhase(
  contest: Pick<ContestDetail, "startTime" | "endTime">,
  nowMs = Date.now(),
): ProctorPhase {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (Number.isFinite(start) && nowMs < start) return "upcoming";
  if (Number.isFinite(end) && nowMs >= end) return "ended";
  return "running";
}

export function buildProctorOverview(
  contest: Pick<ContestDetail, "startTime" | "endTime">,
  participants: readonly ContestParticipant[],
  nowMs = Date.now(),
): ProctorOverview {
  const phase = resolveProctorPhase(contest, nowMs);
  let inProgress = 0;
  let submitted = 0;
  let locked = 0;
  let notStarted = 0;
  let onlineCount = 0;
  let flaggedCount = 0;
  let totalViolations = 0;

  for (const participant of participants) {
    const status = participant.examStatus ?? "not_started";
    if (status === "in_progress" || status === "paused") inProgress += 1;
    else if (status === "submitted") submitted += 1;
    else if (status === "locked") locked += 1;
    else notStarted += 1;

    if (isParticipantLive(participant) || participant.connectionStatus === "online") {
      onlineCount += 1;
    }

    const violations = participant.violationCount ?? 0;
    totalViolations += violations;
    if (violations > 0 || status === "locked") {
      flaggedCount += 1;
    }
  }

  return {
    phase,
    total: participants.length,
    inProgress,
    submitted,
    locked,
    notStarted,
    enteredCount: participants.length - notStarted,
    onlineCount,
    flaggedCount,
    totalViolations,
  };
}

function matchesRosterFilter(
  participant: ContestParticipant,
  filter: ProctorRosterFilter,
): boolean {
  const status = participant.examStatus ?? "not_started";
  switch (filter) {
    case "confirmed":
    case "missing":
    case "pending":
      return participant.checkInState === filter;
    case "checkedOut":
      return participant.checkOutState === "confirmed";
    case "all":
      return true;
    case "in_progress":
      // Locked students are still in the room; the hand-in donut counts them as answering too.
      return status === "in_progress" || status === "paused" || status === "locked";
    case "submitted":
      return status === "submitted";
    case "locked":
      return status === "locked";
    case "not_started":
      return status === "not_started";
    case "flagged":
      return needsAttention(participant);
  }
}

export function filterProctorRoster(
  participants: readonly ContestParticipant[],
  filter: ProctorRosterFilter,
  query: string,
): ContestParticipant[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = participants.filter((participant) => {
    if (!matchesRosterFilter(participant, filter)) return false;
    if (!normalizedQuery) return true;
    return [
      getParticipantDisplayName(participant),
      participant.username,
      participant.email,
      participant.lockReason,
    ]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(normalizedQuery));
  });

  return sortParticipantsByAttention(filtered);
}
