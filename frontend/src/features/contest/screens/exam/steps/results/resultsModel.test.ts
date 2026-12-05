import { describe, expect, it } from "vitest";
import { cellKey, formatBandLabel, parseResultsView, rateStep, rateTone, sortOverview, summarizeTotals } from "./resultsModel";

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

describe("rateTone", () => {
  it("splits score rates into low, middle and high at 40% and 70%", () => {
    expect([0, 0.39, 0.4, 0.69, 0.7, 1].map(rateTone)).toEqual(["low", "low", "mid", "mid", "high", "high"]);
    expect(rateTone(null)).toBeUndefined();
  });
});

describe("sortOverview", () => {
  const base = { kind: "essay" as const, prompt: "", maxScore: 4, counted: true, answered: 2, average: 2, distribution: [] };
  const questions = [
    { ...base, id: "a", label: "01", rate: 0.8, unanswered: 0, zero: 3 },
    { ...base, id: "b", label: "02", rate: null, unanswered: 5, zero: 0 },
    { ...base, id: "c", label: "03", rate: 0.2, unanswered: 1, zero: 1 },
  ];
  const ids = (key: Parameters<typeof sortOverview>[1]) => sortOverview(questions, key).map((question) => question.id);

  it("puts the lowest score rate first and questions without one last", () => {
    expect(ids("rate")).toEqual(["c", "a", "b"]);
  });

  it("keeps paper order, or puts the most blanks or zeros first", () => {
    expect(ids("order")).toEqual(["a", "b", "c"]);
    expect(ids("unanswered")).toEqual(["b", "c", "a"]);
    expect(ids("zero")).toEqual(["a", "c", "b"]);
  });
});
