/** null marks an aisle, false a disabled desk, "" a vacant seat, and a user id an assigned seat. */
export type SeatGrid = (string | null | false)[][];
export interface SeatPlan {
  grid: SeatGrid;
  version: number;
}
