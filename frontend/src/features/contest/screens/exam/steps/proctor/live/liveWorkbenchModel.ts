import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";

export type GridSize = 4 | 9;

const nameOf = (participant: ContestParticipant) => participant.displayName || participant.username;

/** Students whose screen can be watched, by name and then id, so the pages stay put between refreshes. */
export function screenRoster(participants: ContestParticipant[], snapshot: LiveTargetSnapshot): ContestParticipant[] {
  const sharing = new Set(snapshot.targets.filter((target) => target.sources.includes("screen_share")).map((target) => target.userId));
  return participants
    .filter((participant) => sharing.has(String(participant.userId)))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || String(a.userId).localeCompare(String(b.userId)));
}

export function pageCount(total: number, size: GridSize): number {
  return Math.max(1, Math.ceil(total / size));
}

/** The page that holds a student; the first page when they are not on the list. */
export function pageOf(ids: readonly string[], id: string | null, size: GridSize): number {
  const index = id === null ? -1 : ids.indexOf(id);
  return index < 0 ? 0 : Math.floor(index / size);
}

export function pageRows<T>(rows: readonly T[], page: number, size: GridSize): T[] {
  const current = Math.min(Math.max(page, 0), pageCount(rows.length, size) - 1);
  return rows.slice(current * size, (current + 1) * size);
}

export function resolveFocus(params: URLSearchParams): string | null {
  return params.get("focus") || null;
}

export function withFocus(params: URLSearchParams, id: string | null): URLSearchParams {
  const next = new URLSearchParams(params);
  if (id) next.set("focus", id);
  else next.delete("focus");
  return next;
}
