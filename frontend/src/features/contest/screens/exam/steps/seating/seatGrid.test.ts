import { expect, it } from "vitest";
import { assignSeat, changeLane, fillVacancies } from "./seatGrid";

it("preserves aisles and manual assignments when capacity is insufficient", () => {
  const grid = [["", null, "a"]];
  const assigned = fillVacancies(grid, ["a", "b", "c"]);
  expect(["b", "c"]).toContain(assigned[0][0]);
  expect(assigned[0].slice(1)).toEqual([null, "a"]);
  expect(grid).toEqual([["", null, "a"]]);
});

it("moves a student without leaving a duplicate assignment", () => {
  expect(assignSeat([["a", "b"]], 0, 1, "a")).toEqual([["", "a"]]);
});

it("inserts crossing aisles and closes them without moving students out of their desks", () => {
  const seats = [["a", "b"], ["c", ""]];
  const withColumn = changeLane(seats, "column", 0);
  const crossed = changeLane(withColumn, "row", 0);
  expect(crossed).toEqual([["a", null, "b"], [null, null, null], ["c", null, ""]]);
  expect(changeLane(crossed, "row", 0, true)).toBe(crossed);
  expect(changeLane(changeLane(crossed, "row", 1, true), "column", 1, true)).toEqual(seats);
});

it("keeps untouched rows during aisle painting and skips no-op strokes", () => {
  const grid = [["a", ""], ["", "b"]];
  const painted = assignSeat(grid, 0, 1, null);
  expect(painted).toEqual([["a", null], ["", "b"]]);
  expect(painted[1]).toBe(grid[1]);
  expect(assignSeat(painted, 0, 1, null)).toBe(painted);
});
