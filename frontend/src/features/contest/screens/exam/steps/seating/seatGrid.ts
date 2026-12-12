import type { SeatGrid } from "@/core/entities/seatPlan.entity";

export function fillVacancies(grid: SeatGrid, roster: string[]) {
  const seated = new Set(grid.flat());
  const waiting = roster.filter(id => !seated.has(id));
  for (let i = waiting.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [waiting[i], waiting[j]] = [waiting[j], waiting[i]];
  }
  return grid.map(row => row.map(seat => seat === "" ? waiting.pop() ?? "" : seat));
}

export function assignSeat(grid: SeatGrid, row: number, column: number, value: string | null) {
  if (grid[row][column] === value) return grid;
  const next = grid.slice();
  next[row] = grid[row].slice();
  if (value) {
    const previous = grid.findIndex(line => line.includes(value));
    if (previous !== -1) {
      if (previous !== row) next[previous] = grid[previous].slice();
      next[previous][grid[previous].indexOf(value)] = "";
    }
  }
  next[row][column] = value;
  return next;
}

export type LaneAxis = "row" | "column";

// A complete line of empty floor forms a passage between two desk blocks.
// Insertion shifts existing desks and their occupants together.
export function changeLane(grid: SeatGrid, axis: LaneAxis, index: number, remove = false): SeatGrid {
  const lines = axis === "row" ? grid : grid[0].map((_, c) => grid.map(row => row[c]));
  if (index < 0 || index >= lines.length) return grid;
  const next = lines.slice();
  if (remove) {
    if (lines.length === 1 || lines[index].some(cell => cell !== null)) return grid;
    next.splice(index, 1);
  } else {
    if (lines.length >= 40) return grid;
    next.splice(index + 1, 0, Array(lines[0].length).fill(null));
  }
  return axis === "row" ? next : next[0].map((_, r) => next.map(line => line[r]));
}

export const layouts = ["rows", "center", "blocks", "groups"] as const;
export type Layout = typeof layouts[number];

/** Reflow desk blocks in reading order, retaining empty places between students. */
export function applyLayout(grid: SeatGrid, layout: Layout): SeatGrid | null {
  const rows = grid.filter(line => line.some(seat => seat !== null));
  const deskColumns = grid[0].flatMap((_, c) => grid.some(line => line[c] !== null) ? [c] : []);
  const width = deskColumns.length;
  const height = rows.length;
  if (!rows.length) return null;
  const breaks = new Set<number>();
  if (layout === "center") breaks.add(Math.ceil(width / 2));
  if (layout === "blocks") {
    breaks.add(Math.round(width / 3));
    breaks.add(Math.round(2 * width / 3));
  }
  const next: SeatGrid = [];
  for (let r = 0; r < height; r++) {
    const line: SeatGrid[number] = [];
    for (let c = 0; c < width; c++) {
      if (c > 0 && (breaks.has(c) || (layout === "groups" && c % 2 === 0))) line.push(null);
      line.push(rows[r][deskColumns[c]]);
    }
    if (layout === "groups" && r > 0 && r % 2 === 0) next.push(Array(line.length).fill(null));
    next.push(line);
  }
  return next.length <= 40 && next[0].length <= 40 ? next : null;
}

/** Moving a seated person onto another desk exchanges the two occupants. */
export function moveStudent(grid: SeatGrid, row: number, col: number, student: string) {
  const occupant = grid[row][col];
  const previous = grid.findIndex(line => line.includes(student));
  const moved = assignSeat(grid, row, col, student);
  if (previous < 0 || !occupant || moved === grid) return moved;
  moved[previous][grid[previous].indexOf(student)] = occupant;
  return moved;
}
