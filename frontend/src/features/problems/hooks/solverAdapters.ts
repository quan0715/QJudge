import { isSubmissionInProgress } from "@/core/config/status.config";
import type { TestRunResult as TestRunResponse } from "@/core/ports/problem.repository";
import type { SubmissionDetail } from "@/core/entities/submission.entity";
import type { SubmissionResult, TestRunResult } from "@/core/types/solver.types";

export const transformTestRunToResult = (data: TestRunResponse): TestRunResult => {
  const results = data.results || [];
  const cases = results.map((r, idx) => ({
    id: r.case_id?.toString() || `case_${idx}`,
    passed: r.status === "AC",
    status: r.status,
    input: r.input,
    // null = output-only custom case: nothing to show or diff against.
    expectedOutput: r.expected_output ?? undefined,
    actualOutput: r.output,
    error: r.error_message,
    executionTime: r.exec_time,
    memoryUsage: r.memory_usage,
    isHidden: Boolean(r.is_hidden),
  }));

  const passed = cases.filter((r) => r.passed).length;
  const infoCount = cases.filter((r) => r.status === "info").length;
  const failed = results.length - passed - infoCount;

  return {
    type: "run",
    passed,
    failed,
    total: data.total ?? results.length,
    cases,
  };
};

export const transformSubmissionToResult = (data: SubmissionDetail): SubmissionResult => {
  const results = data.results || [];
  const totalTestCases = data.totalTestCases ?? results.length;
  const cases = results.map((r, idx) => ({
    id: r.id?.toString() || `case_${idx}`,
    passed: r.status === "AC",
    status: r.status,
    input: r.input,
    expectedOutput: r.expectedOutput,
    actualOutput: r.output,
    error: r.errorMessage,
    executionTime: r.execTime,
    memoryUsage: r.memoryUsage,
    isHidden: r.isHidden,
  }));
  const passed = cases.filter((r) => r.passed).length;

  return {
    type: "submit",
    status: isSubmissionInProgress(data.status) ? "Pending" : data.status,
    passed,
    total: totalTestCases,
    score: data.score,
    error: data.errorMessage,
    submissionId: data.id,
    cases,
  };
};
