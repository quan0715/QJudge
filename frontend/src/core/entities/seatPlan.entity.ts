/** A cleared space retains its full width, even when the whole column is cleared. */
export const FLOOR = 0;
/** null marks an aisle, false a disabled desk, "" a vacant seat, and a user id an assigned seat. */
export type SeatGrid = (string | null | false | typeof FLOOR)[][];
export interface SeatPlan {
  grid: SeatGrid;
  doors?: SeatDoors;
  version: number;
  excludedUserIds?: string[];
}

/** Left and right as seen from a desk facing the board. */
export type DoorSide = "left" | "right" | "none";
export type SeatDoors = Record<"front" | "rear", DoorSide>;

/** The candidate only sees their own one-based coordinates and anonymous room geometry. */
export interface MySeat {
  row: number;
  column: number;
  grid: ("" | null | false | typeof FLOOR)[][];
  doors?: SeatDoors;
}
