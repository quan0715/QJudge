import { expect, it } from "vitest";
import { applyLayout, assignSeat, changeLane, fillVacancies, moveStudent, paintArea, seatArea } from "./seatGrid";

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
  const painted = paintArea(grid, seatArea({ row: 0, col: 1 }, { row: 0, col: 1 }), "aisle");
  expect(painted).toEqual([["a", null], ["", "b"]]);
  expect(painted[1]).toBe(grid[1]);
  expect(paintArea(painted, seatArea({ row: 0, col: 1 }, { row: 0, col: 1 }), "aisle")).toBe(painted);
});

it("reflows entire aisles without filling individual gaps or losing occupants", () => {
  const original = [["a", null, "b", null], ["", null, "c", "d"]];
  const grouped = applyLayout(original, "groups")!;
  expect(grouped).toEqual([["a", "b", null, null], ["", "c", null, "d"]]);
  expect(applyLayout(grouped, "rows")).toEqual([["a", "b", null], ["", "c", "d"]]);
  expect(applyLayout([Array(40).fill("")], "center")).toBeNull();
});

it("exchanges occupied seats, including within the same row, without changing undo snapshots", () => {
  const grid = [["a", "b"], ["", "c"]];
  expect(moveStudent(grid, 0, 1, "a")).toEqual([["b", "a"], ["", "c"]]);
  expect(moveStudent(grid, 1, 1, "a")).toEqual([["c", "b"], ["", "a"]]);
  expect(grid).toEqual([["a", "b"], ["", "c"]]);
});

it("paints rectangles in either direction without clearing existing desk assignments", () => {
  const grid = [["a", null, null], ["b", "c", ""], [null, null, null]];
  const area = seatArea({ row: 1, col: 2 }, { row: 0, col: 1 });
  const filled = paintArea(grid, area, "desks");
  expect(filled).toEqual([["a", "", ""], ["b", "c", ""], [null, null, null]]);
  expect(filled[1]).toBe(grid[1]);
  expect(paintArea(filled, area, "desks")).toBe(filled);
  const cleared = paintArea(filled, area, "aisle");
  expect(cleared).toEqual([["a", null, null], ["b", null, null], [null, null, null]]);
  expect(paintArea(cleared, area, "aisle")).toBe(cleared);
  expect(grid[1][1]).toBe("c");
});

it("keeps disabled desks out of assignment, respects layout changes and reopens them empty", () => {
  const area = seatArea({ row: 0, col: 0 }, { row: 1, col: 0 });
  const grid = paintArea([["a", null, ""], ["b", null, "c"]], area, "blocked");
  expect(grid).toEqual([[false, null, ""], [false, null, "c"]]);
  expect(applyLayout(grid, "rows")).toEqual([[false, ""], [false, "c"]]);
  expect(fillVacancies(grid, ["a", "c"])).toEqual([[false, null, "a"], [false, null, "c"]]);
  expect(moveStudent(grid, 0, 0, "c")).toBe(grid);
  expect(moveStudent(grid, 0, 1, "c")).toBe(grid);
  expect(paintArea(grid, area, "desks")).toEqual([["", null, ""], ["", null, "c"]]);
});
