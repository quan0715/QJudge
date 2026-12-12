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
  return grid.map((line, r) => line.map((seat, c) => {
    if (r === row && c === column) return value;
    return value && seat === value ? "" : seat;
  }));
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
