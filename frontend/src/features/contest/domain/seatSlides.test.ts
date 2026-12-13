import { expect, it } from "vitest";
import { seatSlides } from "./seatSlides";

const classroom = Array.from({ length: 6 }, (_, r) =>
  Array.from({ length: 12 }, (_, c) => c === 3 || c === 8 ? null : `${r + 1}-${c + 1}`));

it.each([[1366, 490], [1920, 760], [3840, 1600]])("balances sixty seats without shrinking the aisles at %i", (w, h) => {
  const pages = seatSlides(classroom, w, h);
  expect(pages.map(page => page.row.start)).toEqual([0, 3]);
  expect(pages.map(page => page.tracks.columns.total)).toEqual([11, 11]);
  expect(pages[1].cells[0][4]).toEqual("4-5");
  expect(pages.flatMap(page => page.cells.flat()).filter(Boolean)).toHaveLength(60);
});

it("keeps partial gaps full width and every name exactly once across both axes", () => {
  const grid = classroom.map(line => line.slice());
  grid[0][1] = grid[1][1] = null;
  const pages = seatSlides(grid, 500, 350);
  expect(pages[0].tracks.typeAt(0, 1)).toEqual("floor");
  for (const { row, column, cells } of pages) {
    cells.forEach((line, r) => line.forEach((name, c) => {
      if (name) expect(name).toBe(`${row.start + r + 1}-${column.start + c + 1}`);
    }));
  }
  expect(pages.flatMap(page => page.cells.flat()).filter(Boolean).sort()).toEqual(grid.flat().filter(Boolean).sort());
});
