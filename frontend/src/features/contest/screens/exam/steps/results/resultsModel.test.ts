import { describe, expect, it } from "vitest";
import {
  cellKey, composition, kindRates, isResultsTableMode, fitColumnWidths, formatBandLabel, needsAttention, outcomeOf, parseResultsState, gradeBand, rateTone,
  sortStudents, stackColumns, studentOutcomes, studentRate, tileSpan, type ResultsData, type ResultsQuestion,
} from "./resultsModel";

describe("formatBandLabel", () => {
  it("formats backend band labels", () => {
    expect(formatBandLabel("0-9%")).toBe("0–9");
    expect(formatBandLabel("90-100%")).toBe("90–100");
    expect(formatBandLabel("90%-100%")).toBe("90–100");
  });
});

describe("cellKey", () => {
  it("joins question and student", () => {
    expect(cellKey("q1", "7")).toBe("q1:7");
  });
});

describe("parseResultsState", () => {
  it.each([
    ["", "questions"],
    ["view=overview", "questions"],
    ["view=students&layout=list", "students"],
    ["view=nonsense&layout=x", "questions"],
  ])("parses the overview %s", (query, view) => {
    expect(parseResultsState(new URLSearchParams(query))).toEqual({ page: "overview", view });
  });

  it.each(["mode=table", "view=students&layout=table", "view=questions&layout=table", "view=heat", "view=table", "tab=standings", "grading_view=matrix"])(
    "opens the results table for %s", (query) => {
      expect(parseResultsState(new URLSearchParams(query)).page).toBe("table");
      expect(isResultsTableMode(new URLSearchParams(query))).toBe(true);
    });

  it("keeps the overview off the results table", () => {
    expect(isResultsTableMode(new URLSearchParams("view=students"))).toBe(false);
  });
});

describe("needsAttention", () => {
  it("flags rates below 60% only", () => {
    expect([0, 0.59, 0.6, 1, null].map(needsAttention)).toEqual([true, true, false, false, false]);
  });
});

describe("outcomeOf", () => {
  it("classifies paper cells", () => {
    expect(outcomeOf(undefined, false)).toBe("blank");
    expect(outcomeOf({ score: null, max: 4, answered: false }, false)).toBe("blank");
    expect(outcomeOf({ score: null, max: 4, answered: true }, false)).toBe("pending");
    expect(outcomeOf({ score: 0, max: 4, answered: true }, false)).toBe("zero");
    expect(outcomeOf({ score: 4, max: 4, answered: true }, false)).toBe("full");
    expect(outcomeOf({ score: 2, max: 4, answered: true }, false)).toBe("partial");
  });

  it("classifies coding cells", () => {
    expect(outcomeOf({ score: 50, max: 50, status: "AC", answered: true }, true)).toBe("full");
    expect(outcomeOf({ score: 0, max: 50, pending: true, answered: true }, true)).toBe("pending");
    expect(outcomeOf({ score: 20, max: 50, status: "WA", answered: true }, true)).toBe("partial");
    expect(outcomeOf({ score: 0, max: 50, status: "WA", answered: true }, true)).toBe("zero");
    expect(outcomeOf({ score: null, max: 50, answered: false }, true)).toBe("blank");
  });
});

const q = (id: string, maxScore: number, rate: number | null, counted = true): ResultsQuestion => ({
  id, label: id, kind: "essay", prompt: "", maxScore, counted, answered: 0, average: null, rate, unanswered: 0, zero: 0, distribution: [],
});

describe("composition and studentOutcomes", () => {
  const data: ResultsData = {
    questions: [q("q1", 4, 0.5), q("q2", 2, 1)],
    students: [{ id: "a", name: "a", rank: null, total: 6 }, { id: "b", name: "b", rank: null, total: 0 }],
    cells: new Map([
      [cellKey("q1", "a"), { score: 4, max: 4, answered: true }],
      [cellKey("q1", "b"), { score: 0, max: 4, answered: true }],
      [cellKey("q2", "a"), { score: 2, max: 2, answered: true }],
    ]),
  };

  it("counts each outcome over the students for one question", () => {
    expect(composition(data.questions[0], data)).toEqual({ full: 1, partial: 0, zero: 1, blank: 0, pending: 0 });
    expect(composition(data.questions[1], data)).toEqual({ full: 1, partial: 0, zero: 0, blank: 1, pending: 0 });
  });

  it("lists one student's outcomes in paper order", () => {
    expect(studentOutcomes("b", data)).toEqual(["zero", "blank"]);
  });
});

describe("studentRate", () => {
  it("rates a total against a maximum that is not 100", () => {
    expect(studentRate(150, 250)).toBe(0.6);
    expect(studentRate(null, 250)).toBeNull();
    expect(studentRate(10, 0)).toBeNull();
  });
});

describe("stackColumns", () => {
  it("stacks items low to high and keeps 100% in the last column", () => {
    const columns = stackColumns([{ id: "a", rate: 1 }, { id: "b", rate: 0.95 }, { id: "c", rate: 0.6 }, { id: "d", rate: 0 }], 0.05);
    expect(columns.get("a")).toEqual({ column: 19, level: 1 });
    expect(columns.get("b")).toEqual({ column: 19, level: 0 });
    expect(columns.get("c")).toEqual({ column: 12, level: 0 });
    expect(columns.get("d")).toEqual({ column: 0, level: 0 });
  });

  it("puts a rate of 0.3 in the third ten-percent column despite float error", () => {
    expect(stackColumns([{ id: "x", rate: 0.1 + 0.2 }], 0.1).get("x")).toEqual({ column: 3, level: 0 });
  });
});

describe("tileSpan", () => {
  it("widens a tile only at twice the median points or more", () => {
    expect(tileSpan(10, [4, 4, 10, 3])).toBe(2);
    expect(tileSpan(100, [100, 100, 100])).toBe(1);
  });
});

describe("gradeBand", () => {
  it.each([[0, "low"], [0.39, "low"], [0.4, "mid"], [0.59, "mid"], [0.6, "pass"], [0.79, "pass"], [0.8, "high"], [1, "high"]])("puts %s in %s", (rate, band) => {
    expect(gradeBand(rate)).toBe(band);
  });

  it("has no band without a rate", () => {
    expect(gradeBand(null)).toBeUndefined();
  });
});

describe("rateTone", () => {
  it("splits score rates at 60% and 80%", () => {
    expect([0.59, 0.6, 0.79, 0.8].map(rateTone)).toEqual(["low", "mid", "mid", "high"]);
    expect(rateTone(null)).toBeUndefined();
  });
});

describe("sortStudents", () => {
  it("orders totals low to high with missing totals last", () => {
    const s = (id: string, total: number | null) => ({ id, name: id, rank: null, total });
    expect(sortStudents([s("a", 80), s("b", null), s("c", 10)]).map((student) => student.id)).toEqual(["c", "a", "b"]);
  });
});

describe("fitColumnWidths", () => {
  const questions = [{ id: "a", maxScore: 4 }, { id: "b", maxScore: 4 }, { id: "c", maxScore: 12 }];
  const sizes = { preferred: 50, minimum: 34, narrowest: 28 };

  it("keeps the preferred width when there is room", () => {
    const fit = fitColumnWidths(questions, 600, false, sizes);
    expect([...fit.widths.values()]).toEqual([50, 50, 50]);
    expect(fit.overflow).toBe(false);
  });

  it("shrinks equal columns to fit the available width", () => {
    const fit = fitColumnWidths(questions, 120, false, sizes);
    expect([...fit.widths.values()]).toEqual([40, 40, 40]);
    expect(fit.overflow).toBe(false);
  });

  it("stops at the minimum and reports that the table must scroll sideways", () => {
    const fit = fitColumnWidths(questions, 60, false, sizes);
    expect([...fit.widths.values()]).toEqual([34, 34, 34]);
    expect(fit.overflow).toBe(true);
  });

  it("weighs columns by points within the available width", () => {
    const fit = fitColumnWidths(questions, 100, true, sizes);
    expect([...fit.widths.values()]).toEqual([28, 28, 60]);
    expect(fit.overflow).toBe(true);
  });

  it("uses the preferred width before the table has been measured", () => {
    expect([...fitColumnWidths(questions, 0, false, sizes).widths.values()]).toEqual([50, 50, 50]);
    expect(fitColumnWidths(questions, 0, false, sizes).overflow).toBe(false);
  });
});

describe("kindRates", () => {
  const base = { prompt: "", counted: true, answered: 1, average: 0, rate: 0, unanswered: 0, zero: 0, distribution: [] };
  const data: ResultsData = {
    questions: [
      { ...base, id: "m1", label: "01", kind: "single_choice", maxScore: 2 },
      { ...base, id: "m2", label: "02", kind: "single_choice", maxScore: 2 },
      { ...base, id: "e1", label: "03", kind: "essay", maxScore: 6 },
      { ...base, id: "e2", label: "04", kind: "essay", maxScore: 4 },
      { ...base, id: "x", label: "05", kind: "essay", maxScore: 10, counted: false },
    ],
    students: [{ id: "a", name: "a", rank: null, total: 5 }],
    cells: new Map([
      [cellKey("m1", "a"), { score: 2, max: 2, answered: true }],
      [cellKey("e1", "a"), { score: 3, max: 6, answered: true }],
      [cellKey("e2", "a"), { score: null, max: 4, answered: true }],
      [cellKey("x", "a"), { score: 10, max: 10, answered: true }],
    ]),
  };

  it("rates a student per question kind in paper order, a blank answer counting as nothing", () => {
    expect(kindRates("a", data)).toEqual([{ kind: "single_choice", rate: 0.5 }, { kind: "essay", rate: 0.5 }]);
  });

  it("leaves out answers still to be graded and questions that do not count", () => {
    const essayOnly = { ...data, questions: data.questions.filter((question) => question.kind === "essay") };
    expect(kindRates("a", essayOnly)).toEqual([{ kind: "essay", rate: 0.5 }]);
  });
});
