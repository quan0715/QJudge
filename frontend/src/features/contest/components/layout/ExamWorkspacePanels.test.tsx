import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExamWorkspacePanels } from "./ExamWorkspacePanels";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getContestAnnouncements, getContestStandings } from "@/infrastructure/api/repositories";

vi.mock("@/infrastructure/api/repositories", () => ({
  getContestAnnouncements: vi.fn(),
  getContestStandings: vi.fn(),
}));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "student" } }) }));
vi.mock("../../contexts/ContestContext", () => ({ useContest: () => ({ contest: { id: "exam", contestType: "coding" } }) }));
vi.mock("../../contexts/useContestRuntimeNavigator", () => ({ useContestRuntimeNavigator: () => ({ items: [{ kind: "problem", data: { id: "binding", problemId: "coding-id", title: "A+B" } }], answeredIds: new Set() }) }));
vi.mock("../solver/submissions/ContestProblemSubmissions", () => ({ default: ({ contestId, codingProblemId }: { contestId: string; codingProblemId: string }) => <div>紀錄 {contestId}/{codingProblemId}</div> }));
afterEach(cleanup);
it("loads the underlying coding problem history only when expanded and keeps navigation separate", () => {
  const onQuestion = vi.fn();
  render(<ExamWorkspacePanels page="review" onQuestion={onQuestion} />);
  const toggle = screen.getByRole("button", { name: /A\+B.*未提交/ });
  expect(screen.queryByText("紀錄 exam/coding-id")).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("紀錄 exam/coding-id")).toBeVisible();
  expect(onQuestion).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "繼續作答：A+B" }));
  expect(onQuestion).toHaveBeenCalledWith(0);
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("紀錄 exam/coding-id")).not.toBeInTheDocument();
});

it("hands the review page to the overview's records when there is no active answer sheet", () => {
  let slot: HTMLElement | null = null;
  render(<ExamWorkspacePanels page="review" onQuestion={vi.fn()} hasRecords recordsRef={(element) => { slot = element; }} />);
  expect(slot).toBeInstanceOf(HTMLElement);
  expect(screen.queryByText("尚未進入作答")).not.toBeInTheDocument();
});

it("places the review download action inside the same header as its title", () => {
  let target: HTMLElement | null = null;
  render(<ExamWorkspacePanels page="review" onQuestion={vi.fn()} hasRecords reviewActionsRef={element => { target = element; }} />);
  const header = screen.getByRole("heading", {name:"作答內容"}).closest("header");
  expect(target).toBeInstanceOf(HTMLElement);
  expect(header).toContainElement(target);
});

it("leaves the schedule off an overview whose window is not set", () => {
  render(<ExamWorkspacePanels page="overview" onQuestion={vi.fn()} />);
  expect(screen.queryByText(/NaN/)).toBeNull();
});

it("shows the empty student standings when the contest has no ranked submissions", async () => {
  vi.mocked(getContestStandings).mockResolvedValueOnce({ contestId: "exam", contestName: "", problems: [], rows: [] });
  render(<QueryClientProvider client={new QueryClient()}>
    <ExamWorkspacePanels page="standings" onQuestion={vi.fn()} />
  </QueryClientProvider>);
  expect(await screen.findByText("目前沒有排名資料")).toBeVisible();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(getContestStandings).toHaveBeenCalledWith("exam");
});

it("loads the contest announcement feed in the exam preview", async () => {
  vi.mocked(getContestAnnouncements).mockResolvedValueOnce([{
    id: 1, title: "時間提醒", content: "請檢查第二題", created_at: "2026-12-12T01:00:00Z", updated_at: "2026-12-12T01:00:00Z",
  }]);
  render(<QueryClientProvider client={new QueryClient()}>
    <ExamWorkspacePanels preview page="announcements" onQuestion={vi.fn()} />
  </QueryClientProvider>);
  expect(await screen.findByRole("heading", { name: "時間提醒" })).toBeVisible();
  expect(screen.getByText("請檢查第二題")).toBeVisible();
  expect(getContestAnnouncements).toHaveBeenCalledWith("exam");
});
