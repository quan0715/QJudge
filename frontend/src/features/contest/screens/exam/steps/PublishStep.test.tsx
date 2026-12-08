import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type {
  ContestDetail,
  ContestProblemSummary,
  ExamQuestion,
} from "@/core/entities/contest.entity";
import { ExamEditGuard } from "../ExamEditGuard";
import { ExamWorkspaceSlots } from "../ExamWorkspaceSlots";
import PublishStep from "./PublishStep";

const { update, remove, warning, refresh, getPaper, requestStep } = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  warning: vi.fn(),
  refresh: vi.fn(),
  getPaper: vi.fn(),
  requestStep: vi.fn(),
}));

vi.mock("@/infrastructure/api/repositories", () => ({
  updateContest: update,
  deleteContest: remove,
  getExamPaper: getPaper,
}));
vi.mock("@/features/contest/hooks/useExamPublishWarning", () => ({
  useExamPublishWarning: () => warning,
}));
vi.mock("@/features/contest/contexts", () => ({
  useContest: () => ({ refreshContest: refresh }),
  useContestAdmin: () => ({ participants: [] }),
}));

const Where = () => {
  const { pathname, search } = useLocation();
  return (
    <div data-testid="where">
      {pathname}
      {search}
    </div>
  );
};

const paperQuestions: ExamQuestion[] = [
  {
    id: "q1",
    questionType: "single_choice",
    prompt: "Q1",
    options: ["A", "B"],
    correctAnswer: 0,
    score: 40,
    order: 0,
  },
  {
    id: "q2",
    questionType: "essay",
    prompt: "Q2",
    options: [],
    correctAnswer: null,
    score: 60,
    order: 1,
  },
];

const exam = {
  id: "e",
  name: "期中考",
  description: "",
  rules: "",
  status: "draft",
  contestType: "paper_exam",
  examQuestionsCount: 2,
  boundClassroomId: "c1",
  permissions: { canToggleStatus: true, canDeleteContest: true },
  startTime: "2026-05-01T01:00:00.000Z",
  endTime: "2026-05-02T01:00:00.000Z",
  attendanceCheckEnabled: false,
  attendancePhotoPolicy: "room",
  cheatDetectionEnabled: false,
  webcamRequired: false,
  allowMultipleJoins: false,
  scoreboardVisibleDuringContest: false,
  expandQuestionNumbers: false,
} as ContestDetail;

function PublishHarness({
  contest,
}: {
  contest: ContestDetail;
}) {
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setActionHost} />
      <ExamWorkspaceSlots.Provider
        value={{ actionHost, registerBeforeLeave: () => () => {}, requestStep }}
      >
        <Routes>
          <Route
            path="/classrooms/:classroomId/contest/:contestId/admin/publish"
            element={<PublishStep contest={contest} contestId={contest.id} />}
          />
          <Route path="/classrooms/:classroomId/contest/:contestId/admin/compose" element={<Where />} />
          <Route path="/classrooms/:id" element={<Where />} />
        </Routes>
      </ExamWorkspaceSlots.Provider>
    </>
  );
}

const renderPublish = (contest: ContestDetail = exam) =>
  render(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <PublishHarness contest={contest} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  warning.mockResolvedValue(undefined);
  update.mockResolvedValue({});
  remove.mockResolvedValue(undefined);
  getPaper.mockResolvedValue({
    questions: paperQuestions,
    groups: [],
    sections: [],
    blocks: [],
  });
});

it("places read-only config sections on the left, question workbench and overview on the right, and exposes no inline form controls", () => {
  const { container } = renderPublish(exam);

  expect(screen.queryByText(/考場情境/)).toBeNull();
  expect(screen.queryByRole("region", { name: "準備進度" })).toBeNull();
  expect(screen.queryByRole("region", { name: "學生進場流程" })).toBeNull();
  expect(screen.queryByText("期中考")).toBeNull();
  expect(screen.queryAllByRole("switch")).toHaveLength(0);
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  expect(screen.queryAllByRole("textbox")).toHaveLength(0);

  const regions = container.querySelectorAll("section[aria-label]");
  expect(regions).toHaveLength(6);
  expect(regions[0]).toHaveAttribute("aria-label", "考試時段");
  expect(regions[1]).toHaveAttribute("aria-label", "防作弊與簽到");
  expect(regions[2]).toHaveAttribute("aria-label", "作答選項");
  expect(regions[3]).toHaveAttribute("aria-label", "基本資訊");
  expect(regions[4]).toHaveAttribute("aria-label", "試卷與出題工作台");
  expect(regions[5]).toHaveAttribute("aria-label", "試題總覽");

  const scheduleRegion = screen.getByRole("region", { name: "考試時段" });
  expect(within(scheduleRegion).getByText("1 天")).toBeVisible();
  expect(within(scheduleRegion).getByText("開始")).toBeVisible();
  expect(within(scheduleRegion).getByText("結束")).toBeVisible();

  const actionTile = screen.getByRole("region", { name: "試卷與出題工作台" });
  const publishBtn = within(actionTile).getByRole("button", { name: /發布考試/ });
  const editBtn = within(actionTile).getByRole("button", { name: /前往考卷編輯/ });
  expect(publishBtn).toBeVisible();
  expect(publishBtn).toHaveAttribute("data-emphasis", "primary");
  expect(editBtn).toBeVisible();
  expect(editBtn).not.toHaveAttribute("data-surface");
  expect(editBtn).not.toHaveAttribute("data-emphasis");
  expect(within(actionTile).queryByRole("button", { name: /匯出檔案/ })).toBeNull();
});

it("publishes a scheduled draft after checking its paper", async () => {
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: /發布考試/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
  expect(warning).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps publication blocked while a paper warning awaits confirmation", async () => {
  warning.mockResolvedValue("Missing answer");
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: /發布考試/ }));
  expect(await screen.findByText("Missing answer")).toBeVisible();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "button.cancel" }));
  expect(update).not.toHaveBeenCalled();
});

it("returns a published exam to draft only after confirmation and keeps withdraw on the left", async () => {
  renderPublish({ ...exam, status: "published" });
  const actionTile = screen.getByRole("region", { name: "試卷與出題工作台" });
  const withdrawBtn = within(actionTile).getByRole("button", {
    name: /examWorkspace\.publish\.retract/,
  });
  const editBtn = within(actionTile).getByRole("button", { name: /前往考卷編輯/ });
  expect(withdrawBtn).not.toHaveAttribute("data-surface");
  expect(withdrawBtn).not.toHaveAttribute("data-emphasis");
  expect(editBtn).not.toHaveAttribute("data-surface");
  expect(editBtn).not.toHaveAttribute("data-emphasis");
  expect(withdrawBtn.compareDocumentPosition(editBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.click(withdrawBtn);
  expect(await screen.findByRole("dialog")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});

it("opens modals from read-only info and schedule cards to edit name and quick durations", async () => {
  renderPublish();

  fireEvent.click(screen.getByRole("button", { name: /基本資訊/ }));
  const infoDialog = await screen.findByRole("dialog", { name: "編輯考試資訊與作答規則" });
  const input = within(infoDialog).getByRole("textbox", { name: "考試名稱" });
  fireEvent.change(input, { target: { value: "期末考試" } });
  const descInput = within(infoDialog).getByRole("textbox", { name: "考試說明" });
  fireEvent.change(descInput, { target: { value: "期中測試說明" } });
  fireEvent.click(within(infoDialog).getByRole("button", { name: "完成" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { name: "期末考試" }));
  expect(screen.getByText("期中測試說明")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /考試時段/ }));
  const scheduleDialog = await screen.findByRole("dialog", { name: "調整考試時段與時長" });
  fireEvent.click(within(scheduleDialog).getByRole("button", { name: /50 分鐘/ }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(
      "e",
      expect.objectContaining({
        startTime: "2026-05-01T01:00:00.000Z",
        endTime: "2026-05-01T01:50:00.000Z",
      }),
    ),
  );
});

it("opens security and answering options modals on click and reflects updated read-only summaries", async () => {
  renderPublish();

  const securityRegion = screen.getByRole("region", { name: "防作弊與簽到" });
  expect(within(securityRegion).getAllByText("未啟用")).toHaveLength(2);
  fireEvent.click(within(securityRegion).getByRole("button", { name: /防作弊監控/ }));
  const securityDialog = await screen.findByRole("dialog", { name: "防作弊與簽到設定" });
  expect(within(securityDialog).queryByLabelText("考試名稱")).toBeNull();
  fireEvent.click(within(securityDialog).getByRole("switch", { name: "防作弊監控" }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith("e", { cheatDetectionEnabled: true }),
  );
  fireEvent.click(within(securityDialog).getByRole("button", { name: "完成" }));
  expect(within(securityRegion).getByText("已啟用")).toBeVisible();

  const optionsRegion = screen.getByRole("region", { name: "作答選項" });
  fireEvent.click(within(optionsRegion).getByRole("button", { name: /允許斷線重入/ }));
  const optionsDialog = await screen.findByRole("dialog", { name: "考生與作答選項設定" });
  fireEvent.click(within(optionsDialog).getByRole("switch", { name: "允許斷線重入" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { allowMultipleJoins: true }));
  fireEvent.click(within(optionsDialog).getByRole("radio", { name: "1. 2. 3." }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { expandQuestionNumbers: true }));
  fireEvent.click(within(optionsDialog).getByRole("button", { name: "完成" }));
  expect(within(optionsRegion).getByText("1. 2. 3.")).toBeVisible();
});

it("opens config modals as read-only under ExamEditGuard and guards controls inside the modal", async () => {
  const onAttempt = vi.fn();
  render(
    <MemoryRouter initialEntries={["/classrooms/c1/contest/e/admin/publish"]}>
      <ExamEditGuard active onAttempt={onAttempt}>
        <ExamWorkspaceSlots.Provider
          value={{ actionHost: null, registerBeforeLeave: () => () => {}, requestStep }}
        >
          <Routes>
            <Route
              path="/classrooms/:classroomId/contest/:contestId/admin/publish"
              element={<PublishStep contest={exam} contestId={exam.id} />}
            />
          </Routes>
        </ExamWorkspaceSlots.Provider>
      </ExamEditGuard>
    </MemoryRouter>,
  );

  const scheduleBtn = screen.getByRole("button", { name: /考試時段/ });
  fireEvent.pointerDown(scheduleBtn);
  fireEvent.click(scheduleBtn);
  expect(onAttempt).not.toHaveBeenCalled();

  const scheduleDialog = await screen.findByRole("dialog", { name: "調整考試時段與時長" });
  expect(within(scheduleDialog).getByLabelText("開始時間")).toBeVisible();
  expect(within(scheduleDialog).getByLabelText("結束時間")).toBeVisible();

  const closeBtn = within(scheduleDialog).getByRole("button", { name: "關閉" });
  fireEvent.pointerDown(closeBtn);
  fireEvent.click(closeBtn);
  expect(onAttempt).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();

  const securityBtn = screen.getByRole("button", { name: /防作弊監控/ });
  fireEvent.pointerDown(securityBtn);
  fireEvent.click(securityBtn);
  expect(onAttempt).not.toHaveBeenCalled();

  const securityDialog = await screen.findByRole("dialog", { name: "防作弊與簽到設定" });
  const proctorSwitch = within(securityDialog).getByRole("switch", { name: "防作弊監控" });
  fireEvent.pointerDown(proctorSwitch);
  expect(onAttempt).toHaveBeenCalledTimes(1);

  const doneBtn = within(securityDialog).getByRole("button", { name: "完成" });
  fireEvent.pointerDown(doneBtn);
  fireEvent.click(doneBtn);
  expect(onAttempt).toHaveBeenCalledTimes(1);
});

it("opens the info & rules modal and supports markdown rules preview", async () => {
  renderPublish();
  fireEvent.click(screen.getByRole("button", { name: /基本資訊/ }));
  const dialog = await screen.findByRole("dialog", { name: "編輯考試資訊與作答規則" });
  fireEvent.change(within(dialog).getByLabelText("考試規則"), {
    target: { value: "**禁止交談**" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "預覽規則" }));
  expect(within(dialog).getByText("禁止交談")).toBeVisible();
});

it("navigates to the compose workbench from the prepare action list and question overview rows", async () => {
  renderPublish();
  await waitFor(() => expect(getPaper).toHaveBeenCalledWith("e"));
  const actionTile = screen.getByRole("region", { name: "試卷與出題工作台" });
  fireEvent.click(within(actionTile).getByRole("button", { name: /前往考卷編輯/ }));
  expect(requestStep).toHaveBeenCalledWith("compose");

  const overviewTile = screen.getByRole("region", { name: "試題總覽" });
  expect(within(overviewTile).queryByText("自動批改")).toBeNull();
  expect(within(overviewTile).queryByText("人工批改")).toBeNull();
  expect(within(overviewTile).queryByText("平均配分")).toBeNull();
  expect(within(overviewTile).queryByText("試題檢查")).toBeNull();
  expect(within(overviewTile).queryByText(/待修正/)).toBeNull();
  fireEvent.click(within(overviewTile).getByRole("button", { name: /Q1/ }));
  expect(screen.getByTestId("where")).toHaveTextContent("compose?edit_item=q1");
});

it("renders warning status only when paper questions have issues, and shows all coding problems without bank/avg stats", async () => {
  const problems12: ContestProblemSummary[] = Array.from({ length: 12 }, (_, index) => ({
    id: `p${index + 1}`,
    problemId: `cp${index + 1}`,
    label: String.fromCharCode(65 + index),
    title: `Problem ${index + 1}`,
    maxScore: 100,
    difficulty: "easy",
    sourceBank: "bank-1",
  }));
  const { unmount } = renderPublish({
    ...exam,
    contestType: "coding",
    examQuestionsCount: 0,
    problems: problems12,
  });

  const codingOverview = screen.getByRole("region", { name: "試題總覽" });
  expect(within(codingOverview).queryByText("平均配分")).toBeNull();
  expect(within(codingOverview).queryByText("題庫匯入")).toBeNull();
  expect(within(codingOverview).queryByRole("button", { name: /查看全部/ })).toBeNull();
  expect(within(codingOverview).getAllByRole("button")).toHaveLength(12);
  unmount();

  getPaper.mockResolvedValueOnce({
    questions: [
      {
        id: "q-warn",
        questionType: "single_choice",
        prompt: "Question missing answer",
        options: ["A", "B"],
        correctAnswer: null,
        score: 10,
        order: 0,
      },
    ],
    groups: [],
    sections: [],
    blocks: [],
  });
  renderPublish();
  await waitFor(() => expect(getPaper).toHaveBeenCalledWith("e"));
  const paperOverview = screen.getByRole("region", { name: "試題總覽" });
  expect(within(paperOverview).getByText("1 項待修正")).toBeVisible();
});

it("renders coding problem action label and difficulty breakdown on coding exams", () => {
  const codingProblems: ContestProblemSummary[] = [
    { id: "p1", problemId: "cp1", label: "A", title: "Sum", maxScore: 100, difficulty: "easy" },
    { id: "p2", problemId: "cp2", label: "B", title: "Tree", maxScore: 200, difficulty: "hard" },
  ];
  renderPublish({
    ...exam,
    contestType: "coding",
    examQuestionsCount: 0,
    problems: codingProblems,
  });

  const composeTile = screen.getByRole("region", { name: "試卷與出題工作台" });
  expect(within(composeTile).getByRole("button", { name: /前往題目編輯/ })).toBeVisible();
  expect(within(composeTile).getByText(/Easy 1/)).toBeVisible();
  expect(within(composeTile).getByText(/Hard 1/)).toBeVisible();
  expect(within(composeTile).getByText("滿分 300")).toBeVisible();
});

it("confirms and deletes the exam from inside the info edit drawer", async () => {
  renderPublish();
  expect(screen.queryByRole("button", { name: /刪除考試/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /基本資訊/ }));
  const infoDialog = await screen.findByRole("dialog", { name: "編輯考試資訊與作答規則" });
  fireEvent.click(within(infoDialog).getByRole("button", { name: /刪除考試/ }));
  const confirmDialog = await screen.findByRole("dialog");
  expect(confirmDialog).toHaveTextContent("settings.confirmDelete");
  fireEvent.click(within(confirmDialog).getByRole("button", { name: "button.delete" }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("e"));
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/classrooms/c1"));
});
