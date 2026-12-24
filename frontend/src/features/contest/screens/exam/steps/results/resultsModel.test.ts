import { describe, expect, it } from "vitest";
import {
  cellKey, composition, isResultsTableMode, fitColumnWidths, needsAttention, outcomeOf, parseResultsState, gradeBand, rateTone,
  columnMembers, sortStudents, stackColumns, studentOutcomes, studentRate, tileSpan, type ResultsData, type ResultsQuestion,
} from "./resultsModel";

describe("cellKey", () => {
  it("joins question and student", () => {
    expect(cellKey("q1", "7")).toBe("q1:7");
  });
});

describe("parseResultsState", () => {
  it.each([
    ["", "students"],
    ["view=overview", "students"],
    ["view=questions", "questions"],
    ["view=students&layout=list", "students"],
    ["view=nonsense&layout=x", "students"],
  ])("parses the overview %s", (query, view) => {
    expect(parseResultsState(new URLSearchParams(query))).toEqual({ page: "overview", view });
  });

  it.each(["mode=table", "view=students&layout=table", "view=questions&layout=table", "view=heat", "view=table", "tab=standings", "grading_view=matrix"])(
    "opens the results table for %s", (query) => {
      expect(parseResultsState(new URLSearchParams(query)).page).toBe("table");
      expect(isResultsTableMode(new URLSearchParams(query))).toBe(true);
    });

  it("opens the given dashboard when the address names none", () => {
    expect(parseResultsState(new URLSearchParams(""), "questions").view).toBe("questions");
    expect(parseResultsState(new URLSearchParams("view=students"), "questions").view).toBe("students");
    expect(parseResultsState(new URLSearchParams("view=grading")).view).toBe("students");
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
  it("orders totals high to low with missing totals last", () => {
    const s = (id: string, total: number | null) => ({ id, name: id, rank: null, total });
    expect(sortStudents([s("a", 80), s("b", null), s("c", 10)]).map((student) => student.id)).toEqual(["a", "c", "b"]);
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

it("lists the members of one score column", () => {
  const items = [{ id: "a", rate: 0.16 }, { id: "b", rate: 0.19 }, { id: "c", rate: 0.2 }, { id: "d", rate: 0.99 }];
  expect([...columnMembers(items, 0.05, 3)].sort()).toEqual(["a", "b"]);
  expect([...columnMembers(items, 0.05, 19)]).toEqual(["d"]);
  expect(columnMembers(items, 0.05, 7).size).toBe(0);
});
