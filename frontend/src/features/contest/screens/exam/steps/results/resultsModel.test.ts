import { describe, expect, it } from "vitest";
import { cellKey, formatBandLabel, parseResultsView, rateStep, summarizeTotals } from "./resultsModel";

describe("parseResultsView", () => {
  it.each([
    ["", "overview"],
    ["view=table", "table"],
    ["view=heat", "heat"],
    ["view=standings", "overview"],
    ["view=nonsense", "overview"],
    ["tab=standings", "heat"],
    ["grading_view=matrix", "table"],
    ["tab=standings&grading_view=matrix", "table"],
    ["view=table&tab=standings", "table"],
  ])("parses %s as %s", (query, view) => {
    expect(parseResultsView(new URLSearchParams(query))).toBe(view);
  });
});

describe("summarizeTotals", () => {
  it("summarizes totals against 60% of full marks", () => {
    expect(summarizeTotals([30, 60, 90, 59.9], 100)).toEqual({ highest: 90, passRate: 0.5 });
  });

  it("returns no numbers when nobody has a total", () => {
    expect(summarizeTotals([], 100)).toEqual({ highest: null, passRate: null });
  });
});

describe("rateStep", () => {
  it.each([
    [null, 0],
    [0, 1],
    [0.39, 2],
    [0.6, 3],
    [0.8, 4],
    [1, 5],
  ])("maps rate %s to step %s", (rate, step) => {
    expect(rateStep(rate)).toBe(step);
  });
});

describe("formatBandLabel", () => {
  it("formats backend band labels", () => {
    expect(formatBandLabel("0-9%")).toBe("0–9");
    expect(formatBandLabel("90-100%")).toBe("90–100");
  });
});

describe("cellKey", () => {
  it("joins question and student", () => {
    expect(cellKey("q1", "7")).toBe("q1:7");
  });
});
