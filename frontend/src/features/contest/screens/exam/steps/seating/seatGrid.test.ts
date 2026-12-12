import { expect, it } from "vitest";
import { assignSeat, fillVacancies } from "./seatGrid";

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
