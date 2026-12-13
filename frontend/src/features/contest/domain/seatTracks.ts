import { FLOOR, type DoorSide, type SeatDoors, type SeatGrid } from "@/core/entities/seatPlan.entity";

// Only complete aisles can shrink without misaligning desks in adjacent rows.
export function axis(aisles: boolean[]) {
  const units = aisles.map(aisle => aisle ? 0.5 : 1);
  const total = units.reduce<number>((sum, width) => sum + width, 0);
  const indexAt = (fraction: number, reverse: boolean) => {
    let offset = (reverse ? 1 - fraction : fraction) * total;
    for (let i = 0; i < units.length; i++) {
      offset -= units[i];
      if (offset < 0) return i;
    }
    return units.length - 1;
  };
  // Distance in seat units, so both axes compare equally beside half-width aisles.
  const nearestEdge = (fraction: number, reverse: boolean) => {
    const offset = (reverse ? 1 - fraction : fraction) * total;
    let point = 0;
    for (let i = 0; i < units.length; i++) {
      if (offset <= point + units[i] / 2) return { index: i - 1, distance: Math.abs(offset - point) };
      point += units[i];
    }
    return { index: units.length - 1, distance: Math.abs(offset - total) };
  };
  return { total, indexAt, nearestEdge, aisles };
}

export function seatTracks(grid: SeatGrid) {
  const rows = axis(grid.map(line => line.every(cell => cell === null)));
  const columns = axis(grid[0].map((_, c) => grid.every(line => line[c] === null)));
  const typeAt = (r: number, c: number) => {
    if (rows.aisles[r] || columns.aisles[c]) return "aisle";
    const cell = grid[r][c];
    // Partial gaps in older plans occupy full-size cells.
    if (cell === FLOOR || cell === null) return "floor";
    return cell === false ? "blocked" : "desks";
  };
  return { rows, columns, typeAt };
}

export const defaultDoors: SeatDoors = { front: "right", rear: "right" };

// Applying the same transform again converts a displayed side back to the saved side.
export function doorInView(side: DoorSide, reverse = false): DoorSide {
  if (!reverse || side === "none") return side;
  return side === "left" ? "right" : "left";
}
