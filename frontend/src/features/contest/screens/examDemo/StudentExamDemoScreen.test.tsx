import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PageHeaderActionsProvider,
  usePageHeaderActionsSlot,
} from "@/features/app/contexts/PageHeaderActionsContext";
import type { ContestDetail, ExamQuestion } from "@/core/entities/contest.entity";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import StudentExamDemoScreen from "./StudentExamDemoScreen";

const mocks = vi.hoisted(() => ({
  getContest: vi.fn(),
  getExamPaper: vi.fn(),
  getContestProblem: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  getContest: mocks.getContest,
}));

vi.mock("@/infrastructure/api/repositories/examPaper.repository", () => ({
  getExamPaper: mocks.getExamPaper,
}));

vi.mock("@/infrastructure/api/repositories/contestProblems.repository", () => ({
  getContestProblem: mocks.getContestProblem,
}));

vi.mock("@/shared/ui/problem", () => ({
  ProblemHeaderCard: () => <div>題目標頭</div>,
  ProblemPreview: () => <div>題目預覽</div>,
}));

vi.mock("../../components/exam/PaperExamCore", () => ({
  PaperExamCore: ({ items, renderItem, overviewLabel, onSelectOverview }: {
    items: Array<unknown>;
    renderItem: (item: unknown, index: number, mode: "single") => React.ReactNode;
    overviewLabel?: string;
    onSelectOverview?: () => void;
  }) => (
    <div data-testid="paper-exam-preview">
      {onSelectOverview && <button type="button" onClick={onSelectOverview}>{overviewLabel}</button>}
      {items[0] ? renderItem(items[0], 0, "single") : null}
    </div>
  ),
}));

vi.mock("@/features/problems/components/solve/editorview/ProblemFullPageSolve", () => ({
  ProblemFullPageSolve: ({
    testOnly,
    renderSubmissions,
  }: {
    testOnly?: boolean;
    renderSubmissions: () => React.ReactNode;
  }) => (
    <div data-testid="coding-editor-preview">
      {testOnly ? "test-only" : "submission-enabled"}
      {renderSubmissions()}
    </div>
  ),
}));

vi.mock("@/shared/ui/solver/menu/ProblemMenu", () => ({
  ProblemMenu: () => <div>題目選單</div>,
}));

vi.mock("../../components/solver/submissions/ContestProblemSubmissions", () => ({
  default: ({ contestId, codingProblemId }: { contestId: string; codingProblemId: string }) => (
    <div
      data-testid="contest-problem-submissions"
      data-contest-id={contestId}
      data-coding-problem-id={codingProblemId}
    />
  ),
}));

const codingProblem = {
  id: "problem-1",
  title: "Hello World",
  difficulty: "easy",
  tags: [],
  isSolved: false,
  description: "輸出 Hello World",
  languageConfigs: [
    { language: "cpp", templateCode: "int main() {}", isEnabled: true },
  ],
} satisfies CodingProblemDetail;

const buildContest = (contestType: ContestDetail["contestType"]): ContestDetail => ({
  id: "contest-1",
  name: "測試競賽",
  contestType,
  status: "draft",
  examStatus: "not_started",
  problems: [
    {
      id: "contest-problem-1",
      problemId: codingProblem.id,
      label: "A",
      title: codingProblem.title,
      order: 1,
    },
  ],
} as ContestDetail);

const HeaderSlotHost = () => {
  const actions = usePageHeaderActionsSlot();
  return <header>{actions}</header>;
};

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderScreen = () => render(
  <PageHeaderActionsProvider>
    <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/exam-preview/solve"]}>
      <HeaderSlotHost />
      <Routes>
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-preview/solve"
          element={<StudentExamDemoScreen />}
        />
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-preview/submitted"
          element={<Where />}
        />
      </Routes>
    </MemoryRouter>
  </PageHeaderActionsProvider>,
);

describe("StudentExamDemoScreen", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows the working coding editor and submissions for coding contests", async () => {
    mocks.getContest.mockResolvedValue(buildContest("coding"));
    mocks.getExamPaper.mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    mocks.getContestProblem.mockResolvedValue(codingProblem);

    renderScreen();

    expect(await screen.findByTestId("coding-editor-preview")).toHaveTextContent("test-only");
    expect(screen.getByTestId("contest-problem-submissions")).toHaveAttribute(
      "data-coding-problem-id",
      codingProblem.id,
    );
  });

  it("keeps the paper-exam preview for paper exams", async () => {
    mocks.getContest.mockResolvedValue(buildContest("paper_exam"));
    mocks.getExamPaper.mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    mocks.getContestProblem.mockResolvedValue(codingProblem);

    renderScreen();

    expect(await screen.findByTestId("paper-exam-preview")).toBeInTheDocument();
  });

  it("offers no way back to the teacher's page from a preview framed on it", async () => {
    mocks.getContest.mockResolvedValue(buildContest("paper_exam"));
    mocks.getExamPaper.mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    mocks.getContestProblem.mockResolvedValue(codingProblem);
    window.name = "qjudge-exam-preview";
    renderScreen();
    expect(await screen.findByTestId("paper-exam-preview")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /返回/ })).toBeNull();
    window.name = "";
  });

  it("renders the shared stem and consecutive labels for an expanded question group", async () => {
    mocks.getContest.mockResolvedValue({ ...buildContest("paper_exam"), problems: [] });
    const group = { id: "g", title: "Reading", sharedStemMarkdown: "Shared reading passage", expandQuestionNumbers: true, totalScore: 2 };
    const questions = ["a", "b"].map((id, order) => ({
      id, groupId: "g", expandQuestionNumbers: true, prompt: "Read and choose", questionType: "single_choice",
      options: ["Yes", "No"], score: 1, order,
    })) as ExamQuestion[];
    mocks.getExamPaper.mockResolvedValue({ questions, groups: [group], sections: [{ kind: "group", group, items: questions }], blocks: [] });
    renderScreen();
    expect(await screen.findByText("Shared reading passage")).toBeInTheDocument();
    expect(screen.getByText("1–2. · Reading")).toBeInTheDocument();
    expect(screen.getByTestId("exam-question-card-a")).toBeInTheDocument();
  });

  it("opens HandInCheck on submit and navigates to preview receipt when confirmed", async () => {
    mocks.getContest.mockResolvedValue({ ...buildContest("paper_exam"), problems: [] });
    const questions = [
      {
        id: "q1",
        prompt: "Choose A",
        questionType: "single_choice",
        options: ["A", "B"],
        score: 5,
        order: 0,
      },
    ] as ExamQuestion[];
    mocks.getExamPaper.mockResolvedValue({ questions, groups: [], sections: [], blocks: [] });

    renderScreen();

    const submitTrigger = await screen.findByTestId("preview-exam-open-submit-btn");
    fireEvent.click(submitTrigger);

    expect(screen.getByTestId("paper-exam-submit-review-modal")).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /answering\.submit\.confirmButton/ }));
    });

    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/classroom-1/contest/contest-1/exam-preview/submitted",
    );
  });
});
