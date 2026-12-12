import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamHandInProvider, useExamHandIn } from "../../components/workspace/ExamHandIn";
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({showToast:vi.fn()}) }));
import type { ContestDetail, ExamQuestion } from "@/core/entities/contest.entity";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import StudentExamDemoScreen from "./StudentExamDemoScreen";

const mocks = vi.hoisted(() => ({
  submitExam:vi.fn(),endExam:vi.fn(),submitExamAnswer:vi.fn(),
  getContest: vi.fn(),
  getExamPaper: vi.fn(),
  getContestProblem: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  ...mocks,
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
  PaperExamCore: ({ items, renderItem, renderHeader }: {
    items: Array<unknown>; renderHeader?: (item:unknown,index:number,select:()=>void)=>React.ReactNode;
    renderItem: (item: unknown, index: number, mode: "single") => React.ReactNode;
  }) => (
    <div data-testid="paper-exam-preview">
      {items[0] && renderHeader?.(items[0],0,()=>{})}
      {items[0] ? renderItem(items[0], 0, "single") : null}
    </div>
  ),
}));

vi.mock("../../components/coding/CodingAnswerCard", () => ({
  CodingAnswerCard: ({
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
  const handIn = useExamHandIn();
  return handIn.available && <button onClick={handIn.open}>Hand in</button>;
};

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderScreen = () => render(

    <MemoryRouter initialEntries={["/classrooms/classroom-1/contest/contest-1/exam-preview/solve"]}>

      <Routes>
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-preview/solve"
          element={<ExamHandInProvider fallback={null}><HeaderSlotHost /><StudentExamDemoScreen /></ExamHandInProvider>}
        />
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-preview/submitted"
          element={<Where />}
        />
      </Routes>
    </MemoryRouter>,
);

describe("StudentExamDemoScreen", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("preview coding hides submit", async () => {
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

  it("preview hand-in never calls exam write APIs", async () => {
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

    const submitTrigger = await screen.findByRole("button",{name:"Hand in"});
    fireEvent.click(submitTrigger);

    expect(screen.getByRole("dialog",{name:"交卷"})).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name:"確定交卷" }));
    });

    for (const write of [mocks.submitExam,mocks.endExam,mocks.submitExamAnswer]) expect(write).not.toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/classroom-1/contest/contest-1/exam-preview/submitted",
    );
  });
  it("preview paper header shows the preview marker", async () => {
    mocks.getContest.mockResolvedValue({...buildContest("paper_exam"),problems:[]});
    mocks.getExamPaper.mockResolvedValue({questions:[{id:"q",order:0,prompt:"Question",questionType:"true_false",options:[],score:1}],sections:[]});
    renderScreen(); expect(await screen.findByText("預覽")).toBeVisible();
  });
});
