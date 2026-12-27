import { describe, expect, it } from "vitest";
import { isSubmissionInProgress } from "@/core/config/status.config";
import { transformSubmissionToResult, transformTestRunToResult } from "./solverAdapters";

describe("judge result projections", () => {
  it("distinguishes output-only, incorrect and accepted cases while a run is incomplete", () => {
    const result = transformTestRunToResult({
      status: "pending", execution_status: "judging", total: 4,
      results: [
        { case_id: 0, status: "AC", input: "a", output: "", expected_output: "" },
        { case_id: "custom-1", status: "info", input: "b", output: "2", expected_output: null },
        { status: "WA", input: "c", output: "0", expected_output: "3", exec_time: 0, memory_usage: 0 },
      ],
    });
    expect(result).toMatchObject({ total: 4, passed: 1, failed: 1 });
    expect(result.cases).toMatchObject([
      { id: "0", passed: true, expectedOutput: "" },
      { id: "custom-1", passed: false, expectedOutput: undefined },
      { id: "case_2", actualOutput: "0", expectedOutput: "3", executionTime: 0, memoryUsage: 0 },
    ]);
  });

  it.each(["pending", "judging", "AC", "SE", "MLE", "KR"] as const)("maps submission %s", (status) => {
    const result = transformSubmissionToResult({
      id: "42", userId: "u", problemId: "p", language: "python", createdAt: "", code: "",
      status, score: 0, totalTestCases: 5,
      results: [{ id: 7, testCaseId: 1, status: "AC", isHidden: true, execTime: 10, memoryUsage: 12 }],
    });
    const waiting = ["pending", "judging"].includes(status);
    expect(isSubmissionInProgress(status)).toBe(waiting);
    expect(result).toMatchObject({
      type: "submit", submissionId: "42", status: waiting ? "Pending" : status, total: 5,
      passed: 1, score: 0, cases: [{ id: "7", isHidden: true, executionTime: 10, memoryUsage: 12 }],
    });
  });

  it.each([undefined, null, "NS", "Pending", "info"])("does not poll for %s", status => {
    expect(isSubmissionInProgress(status)).toBe(false);
  });
});
