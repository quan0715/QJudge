import { seatTracks } from "../../../../domain/seatTracks";
import { FLOOR, type SeatGrid } from "@/core/entities/seatPlan.entity";

export function fillVacancies(grid: SeatGrid, roster: string[]) {
  const seated = new Set(grid.flat());
  const waiting = roster.filter(id => !seated.has(id));
  for (let i = waiting.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [waiting[i], waiting[j]] = [waiting[j], waiting[i]];
  }
  return grid.map(row => row.map(seat => seat === "" ? waiting.pop() ?? "" : seat));
}

export function assignSeat(grid: SeatGrid, row: number, column: number, value: string) {
  if (typeof grid[row][column] !== "string" || grid[row][column] === value) return grid;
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

export type LaneEdit = { axis: LaneAxis; index: number; action: "insert" | "aisle" | "remove" };

// Insert after the specified track (-1 means before the first). Keep crossing aisles clear.
export function changeLane(grid: SeatGrid, { axis, index, action }: LaneEdit): SeatGrid {
  const lines = axis === "row" ? grid : grid[0].map((_, c) => grid.map(row => row[c]));
  if (index < -1 || index >= lines.length) return grid;
  const next = lines.slice();
  if (action === "remove") {
    if (index < 0 || lines.length === 1) return grid;
    next.splice(index, 1);
  } else {
    if (lines.length >= 40) return grid;
    const allAisles = lines.every(line => line.every(cell => cell === null));
    const added = lines[0].map((_, i) =>
      action === "aisle" || (!allAisles && lines.every(line => line[i] === null)) ? null : "");
    next.splice(index + 1, 0, added);
  }
  return axis === "row" ? next : next[0].map((_, r) => next.map(line => line[r]));
}

/** Moving a seated person onto another desk exchanges the two occupants. */
export function moveStudent(grid: SeatGrid, row: number, col: number, student: string) {
  const occupant = grid[row][col];
  if (typeof occupant !== "string") return grid;
  const previous = grid.findIndex(line => line.includes(student));
  const moved = assignSeat(grid, row, col, student);
  if (previous < 0 || !occupant || moved === grid) return moved;
  moved[previous][grid[previous].indexOf(student)] = occupant;
  return moved;
}

export const brushHints = {
  desks: "paintDesks", blocked: "paintBlocked", floor: "paintFloor", aisle: "paintAisle",
} as const;
export type Brush = keyof typeof brushHints;
export type Cell = { row: number; col: number };

export function seatArea(start: Cell, end: Cell) {
  return {
    top: Math.min(start.row, end.row), bottom: Math.max(start.row, end.row),
    left: Math.min(start.col, end.col), right: Math.max(start.col, end.col),
  };
}

/** A whole drag is one undo step. Drawing a desk over an occupied one keeps its occupant. */
export function paintArea(grid: SeatGrid, area: ReturnType<typeof seatArea>, tool: Exclude<Brush, "aisle">) {
  const tracks = seatTracks(grid);
  const next = grid.slice();
  let changed = false;
  for (let r = area.top; r <= area.bottom; r++) {
    for (let c = area.left; c <= area.right; c++) {
      if (tracks.rows.aisles[r] || tracks.columns.aisles[c]) continue;
      const seat = grid[r][c];
      const value = tool === "floor" ? FLOOR : tool === "blocked" ? false : seat || "";
      if (seat === value) continue;
      if (next[r] === grid[r]) next[r] = grid[r].slice();
      next[r][c] = value;
      changed = true;
    }
  }
  return changed ? next : grid;
}
