import type { DoorSide, SeatDoors, SeatGrid } from "@/core/entities/seatPlan.entity";

// Only complete aisles can shrink without misaligning desks in adjacent rows.
function axis(aisles: boolean[]) {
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
  return { total, indexAt, aisles };
}

export function seatTracks(grid: SeatGrid) {
  return {
    rows: axis(grid.map(line => line.every(cell => cell === null))),
    columns: axis(grid[0].map((_, c) => grid.every(line => line[c] === null))),
  };
}

export const defaultDoors: SeatDoors = { front: "right", rear: "right" };

// Applying the same transform again converts a displayed side back to the saved side.
export function doorInView(side: DoorSide, reverse = false): DoorSide {
  if (!reverse || side === "none") return side;
  return side === "left" ? "right" : "left";
}
