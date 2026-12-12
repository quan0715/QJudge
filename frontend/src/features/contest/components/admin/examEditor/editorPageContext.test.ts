import { describe, expect, it } from "vitest";
import type { ContestProblemSummary } from "@/core/entities/contest.entity";
import { codingProblemPageContext } from "./editorPageContext";

describe("codingProblemPageContext", () => {
  it("names the problem and carries both ids", () => {
    const problem = {
      id: "binding-1",
      problemId: "problem-1",
      label: "A",
      title: "A+B",
    } as ContestProblemSummary;

    expect(codingProblemPageContext(problem)).toEqual({
      type: "problem",
      label: "A. A+B",
      ids: { binding_id: "binding-1", problem_id: "problem-1" },
    });
  });
});
