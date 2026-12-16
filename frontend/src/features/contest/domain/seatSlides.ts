import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { axis, seatTracks } from "./seatTracks";

// Split only at track boundaries. Balance the last page rather than stranding one desk.
function ranges(aisles: boolean[], capacity: number) {
  const result: { start: number; end: number }[] = [];
  const units = aisles.map(aisle => aisle ? 0.5 : 1);
  let remaining = axis(aisles).total;
  let start = 0;
  while (start < units.length) {
    const target = remaining / Math.ceil(remaining / capacity);
    let used = 0;
    let end = start;
    while (end < units.length && used + units[end] <= capacity) {
      used += units[end++];
      if (used >= target) break;
    }
    result.push({ start, end });
    start = end;
    remaining -= used;
  }
  return result;
}

export function seatSlides(grid: SeatGrid, width: number, height: number) {
  if (!grid[0]?.length) return [];
  const room = seatTracks(grid);
  // Budget the same two rulers and walls as SeatMap. Base the minimum
  // readable type on the visible stage, not on the number of students.
  const ruler = Math.max(36, Math.min(68, width * .065, height * .095));
  const font = Math.max(18, Math.min(height, width * .65) * .028);
  // Allow longer labels to wrap. A single outlier must not force the entire
  // room into narrow vertical strips. Latin and numeric glyphs are narrower.
  let longest = 0;
  for (const line of grid) {
    for (const label of line) {
      if (typeof label !== "string") continue;
      let em = 0;
      for (const char of label) em += char.codePointAt(0)! < 128 ? .56 : 1;
      longest = Math.max(longest, em);
    }
  }
  const minWidth = font * Math.max(4, Math.min(5.4, longest + .8));
  const minHeight = Math.max(66, font * (longest > 5 ? 4.1 : 3.6));
  const capacity = (space: number, unit: number) => Math.max(1, Math.floor(space / unit * 2) / 2);
  const rows = ranges(room.rows.aisles, capacity(height - 116 - ruler, minHeight));
  const columns = ranges(room.columns.aisles, capacity(width - 2 * ruler, minWidth));
  // Traverse adjacent blocks instead of jumping diagonally back to the left edge.
  return rows.flatMap((row, i) => (i % 2 ? [...columns].reverse() : columns).map(column => {
    const cells = grid.slice(row.start, row.end).map(line => line.slice(column.start, column.end));
    const tracks = {
      rows: axis(room.rows.aisles.slice(row.start, row.end)),
      columns: axis(room.columns.aisles.slice(column.start, column.end)),
      typeAt: (r: number, c: number) => room.typeAt(row.start + r, column.start + c),
    };
    return { row, column, cells, tracks, ruler };
  })).filter(page => page.cells.some(line => line.some(cell => typeof cell === "string")));
}

export type SeatSlide = ReturnType<typeof seatSlides>[number];

export function seatTransition(from: SeatSlide, to: SeatSlide) {
  const down = to.row.start - from.row.start;
  const right = to.column.start - from.column.start;
  // A diagonal wrap has no shared edge. Crossfade instead of implying adjacency.
  if (down && right) return "fade";
  if (down) return down > 0 ? "up" : "down";
  return right > 0 ? "left" : "right";
}
