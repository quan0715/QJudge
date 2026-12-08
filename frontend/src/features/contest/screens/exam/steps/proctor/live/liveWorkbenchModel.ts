import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";

/** How many windows a grid page holds. */

export type GridLayout = { columns: number; rows: number; perPage: number };

const GAP = 12;
const ASPECT = 16 / 10;
/** Narrower than this, a student's screen is no longer readable. */
export const MIN_WINDOW_WIDTH = 300;
const UNMEASURED: GridLayout = { columns: 2, rows: 2, perPage: 4 };

/**
 * The grid for `count` windows in a `width` x `height` area (inside its 12px padding): everyone on one page at the
 * largest size that fits while a window stays readable, otherwise as many readable windows per page as the area holds.
 */
export function gridLayout(count: number, width: number, height: number): GridLayout {
  const innerWidth = width - 2 * GAP;
  const innerHeight = height - 2 * GAP;
  if (innerWidth <= 0 || innerHeight <= 0) return UNMEASURED;
  const total = Math.max(1, count);

  let best: GridLayout & { windowWidth: number } = { columns: 1, rows: total, perPage: total, windowWidth: 0 };
  for (let columns = 1; columns <= total; columns += 1) {
    const rows = Math.ceil(total / columns);
    const byWidth = (innerWidth - (columns - 1) * GAP) / columns;
    const byHeight = ((innerHeight - (rows - 1) * GAP) / rows) * ASPECT;
    const windowWidth = Math.min(byWidth, byHeight);
    if (windowWidth > best.windowWidth) best = { columns, rows, perPage: total, windowWidth };
  }
  if (best.windowWidth >= MIN_WINDOW_WIDTH) return { columns: best.columns, rows: best.rows, perPage: total };

  const columns = Math.max(1, Math.floor((innerWidth + GAP) / (MIN_WINDOW_WIDTH + GAP)));
  const windowHeight = (innerWidth - (columns - 1) * GAP) / columns / ASPECT;
  const rows = Math.max(1, Math.floor((innerHeight + GAP) / (windowHeight + GAP)));
  return { columns, rows, perPage: columns * rows };
}

const nameOf = (participant: ContestParticipant) => participant.displayName || participant.username;

/** Students whose screen can be watched, by name and then id, so the pages stay put between refreshes. */
export function screenRoster(participants: ContestParticipant[], snapshot: LiveTargetSnapshot): ContestParticipant[] {
  const sharing = new Set(snapshot.targets.filter((target) => target.sources.includes("screen_share")).map((target) => target.userId));
  return participants
    .filter((participant) => sharing.has(String(participant.userId)))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || String(a.userId).localeCompare(String(b.userId)));
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** The page that holds a student; the first page when they are not on the list. */
export function pageOf(ids: readonly string[], id: string | null, size: number): number {
  const index = id === null ? -1 : ids.indexOf(id);
  return index < 0 ? 0 : Math.floor(index / size);
}

export function pageRows<T>(rows: readonly T[], page: number, size: number): T[] {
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
