import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useContest } from "../../contexts/ContestContext";
import ExamReceiptScreen from "./ExamReceiptScreen";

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
    expect(screen.getByText("Draft midterm")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回準備頁" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新體驗流程" })).toBeInTheDocument();
  });
});
