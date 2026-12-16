import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useContest } from "../../contexts/ContestContext";
import { getExamFeedback, sendExamFeedback } from "@/infrastructure/api/repositories/exam.repository";
import ExamReceiptScreen from "./ExamReceiptScreen";

vi.mock("@/infrastructure/api/repositories/exam.repository", () => ({
  getExamFeedback: vi.fn(async () => ({ submitted: false })),
  sendExamFeedback: vi.fn(async () => ({ submitted: true })),
}));
vi.mock("../../contexts/ContestContext", () => ({ useContest: vi.fn() }));
vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));
vi.mock("@/shared/contexts/ContentLanguageContext", () => ({ useContentLanguage: () => ({ contentLanguage: "en" }) }));

describe("submitted exam receipt", () => {
  it.each(["in_progress", "submitted"])("checks the server status on a direct visit (%s)", (examStatus) => {
    vi.mocked(useContest).mockReturnValue({ contest: { name: "Algorithms final", examStatus }, loading: false } as ReturnType<typeof useContest>);
    render(<MemoryRouter initialEntries={["/classrooms/r/contest/e/submitted"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<ExamReceiptScreen />} />
        <Route path="/classrooms/:classroomId/contest/:contestId" element={<p>Exam overview</p>} />
      </Routes>
    </MemoryRouter>);
    expect(screen.queryByRole("button", { name: /語言|主題|language.title|theme.title/ })).toBeNull();
    expect(screen.getByText(examStatus === "submitted" ? "Algorithms final" : "Exam overview")).toBeInTheDocument();
  });

  it.each([true, false])("offers the normal welcome flow only when re-entry is enabled (%s)", (allowMultipleJoins) => {
    vi.mocked(useContest).mockReturnValue({ contest: {
      status: "published", examStatus: "submitted", allowMultipleJoins, hasJoined: true,
      startTime: "2020-01-01T00:00:00Z", endTime: "2099-01-01T00:00:00Z",
    }, loading: false } as ReturnType<typeof useContest>);
    render(<MemoryRouter initialEntries={["/classrooms/r/contest/e/submitted"]}>
      <Routes>
        <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<ExamReceiptScreen />} />
        <Route path="/classrooms/r/contest/e/exam-welcome" element={<p>Exam welcome</p>} />
      </Routes>
    </MemoryRouter>);
    const entry = screen.queryByRole("button", { name: "重新加入" });
    if (!allowMultipleJoins) return expect(entry).toBeNull();
    fireEvent.click(entry!);
    expect(screen.getByText("Exam welcome")).toBeVisible();
  });

  it("renders receipt without redirecting in preview mode and links back to prepare or replay", () => {
    vi.mocked(useContest).mockReturnValue({
      contest: { name: "Draft midterm", examStatus: "not_started" },
      loading: false,
    } as ReturnType<typeof useContest>);
    render(
      <MemoryRouter initialEntries={["/classrooms/r/contest/e/exam-preview/submitted"]}>
        <Routes>
          <Route
            path="/classrooms/:classroomId/contest/:contestId/exam-preview/submitted"
            element={<ExamReceiptScreen preview />}
          />
          <Route
            path="/classrooms/:classroomId/contest/:contestId/admin/publish"
            element={<p>Prepare overview</p>}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Draft midterm")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回準備頁" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新體驗流程" })).toBeInTheDocument();
  });
});

function submittedExam() {
  vi.mocked(useContest).mockReturnValue({ contest: {
    name: "Individual", examStatus: "submitted", individualDurationMinutes: 90,
  }, loading: false } as ReturnType<typeof useContest>);
  render(<MemoryRouter initialEntries={["/classrooms/r/contest/e/submitted"]}>
    <Routes>
      <Route path="/classrooms/:classroomId/contest/:contestId/submitted" element={<ExamReceiptScreen />} />
    </Routes>
  </MemoryRouter>);
}

it("shows the individual exam receipt and only reveals the optional comment after rating", async () => {
  submittedExam();
  expect(screen.getByText("Individual")).toBeVisible();
  const stars = await screen.findAllByRole("radio");
  expect(stars).toHaveLength(5);
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(stars[3]);
  expect(sendExamFeedback).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  clear  " } });
  fireEvent.click(screen.getByRole("button", { name: "precheck.feedback.submit" }));
  const thanks = await screen.findByText("precheck.feedback.thanks");
  expect(thanks).toBeVisible();
  expect(thanks.closest("[data-receipt]")).toHaveAttribute("data-receipt", "sent");
  expect(sendExamFeedback).toHaveBeenCalledWith("e", { rating: 4, comment: "clear" });
  expect(screen.getByRole("img", { name: "precheck.feedback.stars" })).toBeVisible();
  expect(screen.queryByText("precheck.feedback.title")).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("keeps the rating after a failed write and supports a rating without a comment", async () => {
  vi.mocked(sendExamFeedback).mockRejectedValueOnce(new Error("offline"));
  submittedExam();
  const stars = await screen.findAllByRole("radio");
  fireEvent.click(stars[1]);
  const submit = screen.getByRole("button", { name: "precheck.feedback.submit" });
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(stars[1]).toBeChecked();
  fireEvent.click(submit);
  expect(await screen.findByText("precheck.feedback.thanks")).toBeVisible();
  expect(sendExamFeedback).toHaveBeenLastCalledWith("e", { rating: 2 });
});

it("keeps the receipt if loading fails, and shows a thank-you on revisiting a rated attempt", async () => {
  vi.mocked(getExamFeedback).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ submitted: true });
  submittedExam();
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByText("Individual")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "precheck.feedback.retry" }));
  const thanks = await screen.findByText("precheck.feedback.thanks");
  expect(thanks).toBeVisible();
  expect(thanks.closest("[data-receipt]")).toHaveAttribute("data-receipt", "saved");
  expect(screen.queryByRole("radio")).toBeNull();
});
