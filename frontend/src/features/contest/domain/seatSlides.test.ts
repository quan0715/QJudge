import { expect, it } from "vitest";
import { seatSlides, seatTransition } from "./seatSlides";

const classroom = Array.from({ length: 6 }, (_, r) =>
  Array.from({ length: 12 }, (_, c) => c === 3 || c === 8 ? null : `${r + 1}-${c + 1}`));

it.each([[942, 640], [1178, 600], [1920, 760], [3840, 1600]])("fits all six rows at %i", (w, h) => {
  const pages = seatSlides(classroom, w, h);
  expect(pages).toHaveLength(1);
  expect(pages[0].cells).toEqual(classroom);
});

it.each([[1366, 490]])("balances sixty seats without shrinking the aisles at %i", (w, h) => {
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

it("alternates horizontal travel and steps down at the shared edge", () => {
  const pages = seatSlides(classroom, 700, 490);
  expect(pages.map(p => [p.row.start, p.column.start])).toEqual([[0, 0], [0, 6], [3, 6], [3, 0]]);
  expect(pages.map((p, i) => seatTransition(p, pages[(i + 1) % pages.length])))
    .toEqual(["left", "up", "right", "down"]);
  expect(seatTransition(pages[0], pages[2])).toBe("fade");
});

it.each([[942, 640], [1178, 585], [1178, 680], [1766, 935]])("keeps 120 students in two full-width sections at %i", (w, h) => {
  const pages = seatSlides([...classroom, ...classroom], w, h);
  expect(pages.map(p => [p.row.start, p.cells.flat().filter(Boolean).length])).toEqual([[0, 60], [6, 60]]);
});

it("reserves more width for long names", () => {
  const grid = classroom.map(line => line.map(name => name && "Alexandra Montgomery"));
  expect(seatSlides(grid, 942, 640)).toHaveLength(2);
});
