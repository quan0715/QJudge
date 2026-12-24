import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import ContestSubmissionListScreen from "./ContestSubmissionListScreen";

const mocks = vi.hoisted(() => ({ useContestSubmissions: vi.fn() }));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh-TW" } }) }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, username: "teacher" } }) }));
vi.mock("@/features/contest/contexts/ContestContext", () => ({ useContest: () => ({ contest: { id: "exam", problems: [] } }) }));
vi.mock("@/features/contest/hooks/useContestSubmissions", () => ({ useContestSubmissions: mocks.useContestSubmissions }));
vi.mock("@/features/submissions/components", () => ({ SubmissionDetailModal: () => null }));

function renderList(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/contest/:contestId/grade" element={<ContestSubmissionListScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.useContestSubmissions.mockReset();
  mocks.useContestSubmissions.mockReturnValue({ data: { results: [], count: 0 }, isLoading: false, isFetching: false, refetch: vi.fn() });
});

it("filters embedded submissions by the student in the URL", () => {
  renderList("/contest/exam/grade?grading_student=42");
  expect(mocks.useContestSubmissions).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "42" }));
});

it("clears the student filter", () => {
  renderList("/contest/exam/grade?grading_student=42");
  fireEvent.click(screen.getByRole("button", { name: "submissions.clearStudentFilter" }));
  expect(mocks.useContestSubmissions).toHaveBeenLastCalledWith(expect.objectContaining({ userId: undefined }));
});

it("shows every student without the parameter", () => {
  renderList("/contest/exam/grade");
  expect(mocks.useContestSubmissions).toHaveBeenLastCalledWith(expect.objectContaining({ userId: undefined }));
  expect(screen.queryByRole("button", { name: "submissions.clearStudentFilter" })).toBeNull();
});

it("keeps the student filter and resets paging when changing size or status", async () => {
  mocks.useContestSubmissions.mockReturnValue({ data: { results: [], count: 115 }, isLoading: false, isFetching: false });
  renderList("/contest/exam/grade?grading_student=42");
  const next = () => fireEvent.click(screen.getByRole("button", { name: "pagination.next" }));
  const check = (page: number, pageSize: number, statusFilter = "all") => {
    expect(mocks.useContestSubmissions).toHaveBeenLastCalledWith(expect.objectContaining({
      userId: "42", page, pageSize, statusFilter,
    }));
  };
  next();
  check(2, 20);
  fireEvent.keyDown(screen.getByRole("button", { name: /pagination.itemsPerPage/ }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "50" }));
  await waitFor(() => check(1, 50));
  next();
  check(2, 50);
  fireEvent.keyDown(screen.getByRole("button", { name: /submissions.selectStatus/ }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "submissions.wa" }));
  await waitFor(() => check(1, 50, "WA"));
});
