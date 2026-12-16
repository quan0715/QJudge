/**
 * End-to-end integration test for the contest solver → submissions chain.
 *
 * Simulates what ContestProblemScreen does: runs useContestProblemSelection
 * against a contest with problems that carry distinct binding vs coding-problem
 * UUIDs, pipes the derived selectedCodingProblemId into ContestProblemSubmissions,
 * and asserts that the repository layer ultimately receives CodingProblem.id
 * — not ContestQuestionBinding.id — in the `problem` query param.
 *
 * Regression guard: the hook unit test alone would not catch a future refactor
 * that reverted the prop wiring (e.g. passing selectedProblemId again).
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

import { useContestProblemSelection } from "@/features/contest/hooks/useContestProblemSelection";
import { SubmissionTarget } from "../../workspace/examRailTarget";
import ContestProblemSubmissions from "./ContestProblemSubmissions";
import type {
  ContestDetail,
  ContestProblemSummary,
  ScoreboardRow,
} from "@/core/entities/contest.entity";

vi.mock("@/infrastructure/api/repositories", () => ({
  getContestProblem: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/infrastructure/api/repositories/submission.repository", () => ({
  getSubmissions: vi.fn().mockResolvedValue({ results: [], count: 0 }),
}));

vi.mock("@/features/auth/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 42 } }),
}));

import { getSubmissions } from "@/infrastructure/api/repositories/submission.repository";

const CONTEST_ID = "contest-uuid";
const BINDING_ID = "binding-aaa-1111-2222-3333-444444444444";
const CODING_PROBLEM_ID = "coding-aaa-1111-2222-3333-444444444444";

const makeContest = (): ContestDetail =>
  ({
    id: CONTEST_ID,
    problems: [
      {
        id: BINDING_ID,
        problemId: CODING_PROBLEM_ID,
        label: "A",
        title: "Problem A",
      } satisfies ContestProblemSummary,
    ],
  }) as unknown as ContestDetail;

interface WrapperProps {
  contest: ContestDetail;
  initialProblemId: string;
}

function ContestSolverHarness({ contest, initialProblemId }: WrapperProps) {
  const selection = useContestProblemSelection({
    contest,
    myRank: null as ScoreboardRow | null,
    initialProblemId,
  });
  if (!selection.selectedCodingProblemId) return null;
  return (
    <ContestProblemSubmissions
      contestId={contest.id}
      codingProblemId={selection.selectedCodingProblemId}
    />
  );
}

function renderWithProviders(node: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ContestProblemSubmissions integration — coding-problem id wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the empty history only after the rail query succeeds", async () => {
    const { container } = renderWithProviders(
      <SubmissionTarget.Provider value={document.createElement("div")}>
        <ContestProblemSubmissions contestId={CONTEST_ID} codingProblemId={CODING_PROBLEM_ID} />
      </SubmissionTarget.Provider>,
    );
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeVisible();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("shows a failed history request as an error instead of an empty list", async () => {
    vi.mocked(getSubmissions).mockRejectedValueOnce(new Error("offline"));
    renderWithProviders(
      <SubmissionTarget.Provider value={document.createElement("div")}>
        <ContestProblemSubmissions contestId={CONTEST_ID} codingProblemId={CODING_PROBLEM_ID} />
      </SubmissionTarget.Provider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps wrong answers and compilation errors visible in the student's history", async () => {
    vi.mocked(getSubmissions).mockResolvedValueOnce({
      count: 2,
      results: (["WA", "CE"] as const).map((status) => ({
        id: status, status, problemId: CODING_PROBLEM_ID, userId: "42",
        language: "cpp", score: 0, execTime: 12, createdAt: "2026-05-01T10:00:00Z",
      })),
    });
    renderWithProviders(<ContestProblemSubmissions contestId={CONTEST_ID} codingProblemId={CODING_PROBLEM_ID} />);
    expect(await screen.findByText("答案錯誤")).toBeVisible();
    expect(screen.getByText("編譯錯誤")).toBeVisible();
  });

  it("resets to page one when the student changes the page size", async () => {
    const page = { results: [], count: 45 };
    vi.mocked(getSubmissions).mockResolvedValueOnce(page).mockResolvedValueOnce(page).mockResolvedValueOnce(page);
    renderWithProviders(<ContestProblemSubmissions contestId={CONTEST_ID} codingProblemId={CODING_PROBLEM_ID} />);
    await screen.findByText("1 / 3");
    fireEvent.click(screen.getByRole("button", { name: /next|下一頁/i }));
    await screen.findByText("2 / 3");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "50" } });
    await screen.findByText("1 / 1");
    expect(getSubmissions).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, page_size: 50 }));
  });

  it("forwards CodingProblem.id (not ContestQuestionBinding.id) to the submissions repository", async () => {
    renderWithProviders(
      <ContestSolverHarness
        contest={makeContest()}
        initialProblemId={BINDING_ID}
      />,
    );

    await waitFor(() => {
      expect(getSubmissions).toHaveBeenCalled();
    });

    const call = vi.mocked(getSubmissions).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call).toBeDefined();
    expect(call.problem).toBe(CODING_PROBLEM_ID);
    expect(call.problem).not.toBe(BINDING_ID);
    expect(call.contest).toBe(CONTEST_ID);
    expect(call.user).toBe(42);
    expect(call.include_all).toBe("true");
    expect(call).not.toHaveProperty("status");
  });

  it("still forwards the right CodingProblem.id when the URL carries the coding id directly", async () => {
    renderWithProviders(
      <ContestSolverHarness
        contest={makeContest()}
        initialProblemId={CODING_PROBLEM_ID}
      />,
    );

    await waitFor(() => {
      expect(getSubmissions).toHaveBeenCalled();
    });

    const call = vi.mocked(getSubmissions).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call?.problem).toBe(CODING_PROBLEM_ID);
  });
});
