import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useExamHandIn } from "../../components/workspace/ExamHandIn";
import { ExamHandInProvider } from "../../components/workspace/ExamHandInProvider";
const toast = { showToast: vi.fn() };
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => toast }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1 } }) }));
vi.mock("../../contexts/ContestContext", () => ({ useContest: () => ({ contest: mocks.contest }) }));
vi.mock("../../hooks/useContestNavigationGuard", () => ({ useContestNavigationGuard: vi.fn() }));
vi.mock("../../hooks/useCodingRuntimeNavigator", () => ({ useCodingRuntimeNavigator: vi.fn() }));
vi.mock("@/features/problems/contexts/useJudgeQueue", () => ({
  useJudgeProblemStatuses: () => ({}), useLatestSubmissionVerdicts: () => ({}),
}));
vi.mock("@/infrastructure/api/repositories/examAnswers.repository", () => ({
  getMyExamAnswers: mocks.getMyExamAnswers, submitExamAnswer: mocks.submitExamAnswer,
}));
import type { ContestDetail, ExamQuestion } from "@/core/entities/contest.entity";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import ContestSolveScreen from "../ContestSolveScreen";
import { ExamRehearsal } from "../../contexts/ExamRehearsal";
import { rehearsalContest } from "../../domain/rehearsal";

const mocks = vi.hoisted(() => ({
  handInTrial:vi.fn(),submitExam:vi.fn(),endExam:vi.fn(),submitExamAnswer:vi.fn(),
  contest: null as ContestDetail | null,
  getMyExamAnswers: vi.fn(),
  getExamPaper: vi.fn(),
  getContestProblem: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories/submission.repository", () => ({
  handInRehearsal: mocks.handInTrial,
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
  ProblemPreview: () => <div>題目預覽</div>,
}));

vi.mock("../../components/exam/PaperExamCore", () => ({
  PaperExamCore: ({ items, renderItem, renderHeader }: {
    items: Array<unknown>; renderHeader?: (item:unknown,index:number,select:()=>void)=>React.ReactNode;
    renderItem: (item: unknown, index: number) => React.ReactNode;
  }) => (
    <div data-testid="paper-exam-preview">
      {items[0] && renderHeader?.(items[0],0,()=>{})}
      {items[0] ? renderItem(items[0], 0) : null}
    </div>
  ),
}));

vi.mock("../../components/coding/CodingAnswerCard", () => ({
  CodingAnswerCard: ({
    renderSubmissions,
  }: {
    renderSubmissions: () => React.ReactNode;
  }) => (
    <div data-testid="coding-editor-preview">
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
          element={<ExamHandInProvider fallback={null}><HeaderSlotHost />
            <ExamRehearsal.Provider value={{ home: "/exam-preview", attendance: null, recordAttendance: vi.fn() }}>
              <ContestSolveScreen />
            </ExamRehearsal.Provider></ExamHandInProvider>}
        />
        <Route
          path="/classrooms/:classroomId/contest/:contestId/exam-preview/submitted"
          element={<Where />}
        />
      </Routes>
    </MemoryRouter>,
);

describe("teacher rehearsal uses the student solver", () => {
  beforeAll(async () => {
    // Compile the real lazy routes outside the DOM query timeout.
    await Promise.all([import("../ContestProblemScreen"), import("./PaperExamAnsweringScreen")]);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uses the same submission history in a coding rehearsal", async () => {
    mocks.contest = rehearsalContest(buildContest("coding"), Date.now(), null);
    mocks.getExamPaper.mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    mocks.getContestProblem.mockResolvedValue(codingProblem);

    renderScreen();

    expect(await screen.findByTestId("contest-problem-submissions")).toBeVisible();
  });

  it("uses the standard empty paper message", async () => {
    mocks.contest = rehearsalContest(buildContest("paper_exam"), Date.now(), null);
    mocks.getExamPaper.mockResolvedValue({ questions: [], groups: [], sections: [], blocks: [] });
    mocks.getContestProblem.mockResolvedValue(codingProblem);

    renderScreen();

    expect(await screen.findByText("answering.noQuestions")).toBeVisible();
  });

  it("renders the shared stem and consecutive labels for an expanded question group", async () => {
    mocks.contest = rehearsalContest({ ...buildContest("paper_exam"), problems: [] }, Date.now(), null);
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

  it("preview hand-in saves a trial receipt without writing student answers", async () => {
    mocks.contest = rehearsalContest({ ...buildContest("paper_exam"), problems: [] }, Date.now(), null);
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

    await waitFor(() => expect(screen.getByTestId("where")).toBeVisible(), { timeout: 5000 });
    expect(mocks.handInTrial).toHaveBeenCalledWith("contest-1", expect.any(String), {});
    for (const write of [mocks.getMyExamAnswers,mocks.submitExam,mocks.endExam,mocks.submitExamAnswer]) expect(write).not.toHaveBeenCalled();
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/classrooms/classroom-1/contest/contest-1/exam-preview/submitted",
    );
  });
  it("uses the student paper header without a preview marker", async () => {
    mocks.contest = rehearsalContest({...buildContest("paper_exam"),problems:[]}, Date.now(), null);
    mocks.getExamPaper.mockResolvedValue({questions:[{id:"q",order:0,prompt:"Question",questionType:"true_false",options:[],score:1}],sections:[]});
    renderScreen();
    expect(await screen.findByTestId("exam-question-card-q")).toBeVisible();
    expect(screen.queryByText("預覽")).toBeNull();
  });
});
