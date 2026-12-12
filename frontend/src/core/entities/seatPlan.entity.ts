/** null marks an aisle, "" a vacant seat, and a user id an assigned seat. */
export type SeatGrid = (string | null)[][];
export interface SeatPlan {
  grid: SeatGrid;
  version: number;
}
