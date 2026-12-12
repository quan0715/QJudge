import { seatTracks } from "../../../../domain/seatTracks";
import { expect, it } from "vitest";
import { assignSeat, changeLane, fillVacancies, moveStudent, paintArea, seatArea } from "./seatGrid";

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
  const withColumn = changeLane(seats, { axis: "column", index: 0, action: "aisle" });
  const crossed = changeLane(withColumn, { axis: "row", index: 0, action: "aisle" });
  expect(crossed).toEqual([["a", null, "b"], [null, null, null], ["c", null, ""]]);
  const removeRow = changeLane(crossed, { axis: "row", index: 1, action: "remove" });
  expect(changeLane(removeRow, { axis: "column", index: 1, action: "remove" })).toEqual(seats);
  expect(changeLane(withColumn, { axis: "row", index: -1, action: "insert" })[0]).toEqual(["", null, ""]);
  expect(changeLane(withColumn, { axis: "column", index: 0, action: "remove" })).toEqual([[null, "b"], [null, ""]]);
  const one = [["a"]];
  expect(changeLane(one, { axis: "row", index: 0, action: "remove" })).toBe(one);
  const full = [Array(40).fill("")];
  expect(changeLane(full, { axis: "column", index: 0, action: "aisle" })).toBe(full);
});

it("clears a full column without collapsing it or overwriting a crossing aisle", () => {
  const area = seatArea({ row: 0, col: 0 }, { row: 1, col: 1 });
  const erased = paintArea([["a", null, ""], [false, null, "b"]], area, "floor");
  expect(erased).toEqual([[0, null, ""], [0, null, "b"]]);
  expect(seatTracks(erased).columns.total).toBe(2.5);
  expect(moveStudent(erased, 0, 0, "b")).toBe(erased);
  expect(fillVacancies(erased, ["a", "b"])).toEqual([[0, null, "a"], [0, null, "b"]]);
  expect(paintArea(erased, area, "desks")).toEqual([["", null, ""], ["", null, "b"]]);
});

it("keeps untouched rows during erasing and skips no-op strokes", () => {
  const grid = [["a", ""], ["", "b"]];
  const painted = paintArea(grid, seatArea({ row: 0, col: 1 }, { row: 0, col: 1 }), "floor");
  expect(painted).toEqual([["a", 0], ["", "b"]]);
  expect(painted[1]).toBe(grid[1]);
  expect(paintArea(painted, seatArea({ row: 0, col: 1 }, { row: 0, col: 1 }), "floor")).toBe(painted);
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
  const cleared = paintArea(filled, area, "floor");
  expect(cleared).toEqual([["a", 0, 0], ["b", 0, 0], [null, null, null]]);
  expect(paintArea(cleared, area, "floor")).toBe(cleared);
  expect(grid[1][1]).toBe("c");
});

it("keeps disabled desks out of assignment, reopens them empty", () => {
  const area = seatArea({ row: 0, col: 0 }, { row: 1, col: 0 });
  const grid = paintArea([["a", null, ""], ["b", null, "c"]], area, "blocked");
  expect(grid).toEqual([[false, null, ""], [false, null, "c"]]);
  expect(fillVacancies(grid, ["a", "c"])).toEqual([[false, null, "a"], [false, null, "c"]]);
  expect(moveStudent(grid, 0, 0, "c")).toBe(grid);
  expect(moveStudent(grid, 0, 1, "c")).toBe(grid);
  expect(paintArea(grid, area, "desks")).toEqual([["", null, ""], ["", null, "c"]]);
});
