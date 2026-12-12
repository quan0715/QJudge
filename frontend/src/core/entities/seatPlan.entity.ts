/** null marks an aisle, false a disabled desk, "" a vacant seat, and a user id an assigned seat. */
export type SeatGrid = (string | null | false)[][];
export interface SeatPlan {
  grid: SeatGrid;
  doors?: SeatDoors;
  version: number;
}

/** Left and right as seen from a desk facing the board. */
export type DoorSide = "left" | "right" | "none";
export type SeatDoors = Record<"front" | "rear", DoorSide>;
