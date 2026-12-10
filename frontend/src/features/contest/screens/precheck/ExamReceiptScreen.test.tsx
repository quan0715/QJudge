import { render, screen } from "@testing-library/react";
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

  it("keeps a preview framed on the teacher's page inside the preview", () => {
    window.name = "qjudge-exam-preview";
    vi.mocked(useContest).mockReturnValue({
      contest: { name: "Draft midterm", examStatus: "not_started" },
      loading: false,
    } as ReturnType<typeof useContest>);
    render(
      <MemoryRouter initialEntries={["/classrooms/r/contest/e/exam-preview/submitted"]}>
        <Routes>
          <Route path="/classrooms/:classroomId/contest/:contestId/exam-preview/submitted" element={<ExamReceiptScreen preview />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "返回準備頁" })).toBeNull();
    expect(screen.getByRole("button", { name: "重新體驗流程" })).toBeInTheDocument();
    window.name = "";
  });
});
