import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import * as classrooms from "@/infrastructure/api/repositories/classroom.repository";
import { openAdvanced, openRestartDialog } from "../__tests__/restart";
import { ActivityFixture } from "../__tests__/ActivityFixture";
import { ToastProvider } from "@/shared/contexts";
import { agentRun, createFakeAgent, SESSION_ID, type FakeAgentOptions } from "../__stories__/agentConversation.fixtures";
import { createExamServer, examQuestion, type ExamServerOptions } from "../__stories__/examServer.fixtures";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import { ExamApproval } from "../components/conversation/ExamApproval";
import AgentScreen from "./AgentScreen";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "white" }) }));
vi.mock("react-i18next", async (importOriginal) => importOriginal());

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Options {
  exam?: ExamServerOptions;
  agent?: FakeAgentOptions;
  path?: string;
}

async function renderScreen({ exam, agent, path = "/agent?exam=c1&question=q1" }: Options = {}) {
  const server = createExamServer(exam);
  vi.stubGlobal("fetch", server.fetch);
  /** Saves and messages in the order the servers saw them. */
  const startRun = vi.fn(async (sessionId: string | number, _text: string, _options?: unknown) =>
    agentRun("running", { sessionId: String(sessionId), lastEventSeq: 0 }),
  );
  const { repository, transport } = createFakeAgent({ ...agent, base: { startRun, ...agent?.base } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route
            path="/agent"
            element={
              <ActivityFixture>
                <AgentCopilotBoundary repository={repository} transport={transport} ownerKey="7">
                  <AgentScreen />
                </AgentCopilotBoundary>
              </ActivityFixture>
            }
          />
          <Route path="/classrooms" element={<p>Classrooms page</p>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText("載入中")).not.toBeInTheDocument());
  return { server, startRun };
}

const input = () => screen.getByRole("textbox", { name: "訊息" });
function say(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "送出" }));
}
function editPrompt(value: string) {
  fireEvent.click(screen.getByRole("button", { name: "編輯文字：題目" }));
  fireEvent.change(screen.getByRole("textbox", { name: "題目" }), { target: { value } });
}

it("opens only papers from a conversation without an exam and drills into a question", async () => {
  const room = {
    id: "room-1", name: "Algorithms", currentUserRole: "owner" as const,
    description: "", ownerUsername: "teacher", memberCount: 1, isArchived: false, icon: "", coverUrl: "", createdAt: "",
  };
  const paper = {
    contestId: "c1", contestName: "Midterm", contestType: "paper_exam" as const, contestStatus: "draft" as const,
    contestDescription: "", contestStartTime: "", contestEndTime: "", contestOwnerUsername: "teacher",
    participantCount: 0, submittedCount: 0, boundAt: "",
  };
  const coding = { ...paper, contestId: "c2", contestName: "Code contest", contestType: "coding" as const };
  vi.spyOn(classrooms, "getClassrooms").mockResolvedValue([room]);
  vi.spyOn(classrooms, "getClassroom").mockResolvedValue({
    ...room, inviteCode: null, inviteCodeEnabled: false, members: [], announcements: [], updatedAt: "",
    contests: [coding, paper],
  });
  await renderScreen({ path: "/agent" });
  const t = i18n.getFixedT("zh-TW", "agent");
  const rail = within(screen.getByRole("navigation", { name: t("workspaceLink") }));
  const papers = rail.getByRole("button", { name: t("bench.papers") });
  fireEvent.click(papers);
  const entry = await screen.findByRole("button", { name: /Midterm/ }, { timeout: 10000 });
  expect(papers).toHaveAttribute("aria-current", "page");
  expect(screen.queryByText(coding.contestName)).toBeNull();
  fireEvent.click(entry);
  expect(await screen.findByText("Prompt q1")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: t("bench.allPapers") }));
  expect(await screen.findByText(paper.contestName)).toBeVisible();
});

it("switches whole workspaces without losing a draft or a question", async () => {
  await renderScreen();
  const t = i18n.getFixedT("zh-TW", "agent");
  const rail = within(screen.getByRole("navigation", { name: t("workspaceLink") }));
  const composer = input();
  fireEvent.change(composer, { target: { value: "改寫這題" } });
  const paper = rail.getByRole("button", { name: t("bench.papers") });
  await screen.findByText("Prompt q1");
  fireEvent.click(paper);
  expect(paper).toHaveAttribute("aria-current", "page");
  expect(composer).not.toBeVisible();
  expect(screen.getByText("Prompt q1")).toBeVisible();
  fireEvent.click(rail.getByRole("button", { name: t("tasks.tasks") }));
  expect(await screen.findByRole("complementary", { name: t("tasks.tasks") })).toBeVisible();
  expect(composer).not.toBeVisible();
  fireEvent.click(rail.getByRole("button", { name: t("chatWorkspace") }));
  expect(input()).toBe(composer);
  expect(composer).toHaveValue("改寫這題");
  fireEvent.click(paper);
  expect(screen.getByText("Prompt q1")).toBeVisible();
  fireEvent.click(rail.getByRole("button", { name: t("backToClassrooms") }));
  expect(await screen.findByText("Classrooms page")).toBeVisible();
});

it("keeps a draft and the selected question while the teacher chats full width", async () => {
  const t = i18n.getFixedT("zh-TW", "agent");
  await renderScreen();
  fireEvent.change(input(), { target: { value: "先別換題" } });
  fireEvent.click(await screen.findByRole("button", { name: t("tasks.tasks") }));
  const tasks = await screen.findByRole("complementary", { name: t("tasks.tasks") });
  fireEvent.click(within(tasks).getByRole("button", { name: t("tasks.close") }));
  await waitFor(() => expect(tasks).not.toBeInTheDocument());
  expect(input()).toHaveValue("先別換題");
  fireEvent.click(await screen.findByRole("button", { name: "收合期中考" }));
  expect(screen.queryByRole("region", { name: "考試" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "顯示期中考" }));
  expect(await screen.findByText("Prompt q1")).toBeVisible();
  expect(input()).toHaveValue("先別換題");
});

it("offers to check the open exam without sending or replacing a draft", async () => {
  const { startRun } = await renderScreen();
  const check = await screen.findByRole("button", { name: "檢查這份考卷" });
  fireEvent.click(check);
  expect(input()).toHaveFocus();
  expect((input() as HTMLTextAreaElement).value).toContain("考卷");
  expect(startRun).not.toHaveBeenCalled();
  fireEvent.change(input(), { target: { value: "只看第一題" } });
  expect(check).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "關閉" }));
  await waitFor(() => expect(screen.queryByLabelText("考試")).not.toBeInTheDocument());
  expect(input()).toHaveValue("只看第一題");
  expect(startRun).not.toHaveBeenCalled();
});

it("keeps translation behind more and asks for a preview without sending", async () => {
  const { startRun } = await renderScreen();
  await screen.findByRole("button", { name: "幫我出題" });
  expect(screen.queryByText("翻譯這題")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "更多操作" }));
  fireEvent.click(await screen.findByRole("button", { name: "翻譯這題" }));
  expect((input() as HTMLTextAreaElement).value).toContain("保留程式碼和原題");
  expect(startRun).not.toHaveBeenCalled();
});

it("suggests reviewing answers and results when the paper has attempts", async () => {
  const { startRun } = await renderScreen({ exam: { contest: { has_exam_attempts: true } } });
  const grade = await screen.findByRole("button", { name: "批改這題" });
  expect(screen.getByRole("button", { name: "考後分析" })).toBeVisible();
  expect(screen.queryByText("幫我出題")).toBeNull();
  fireEvent.click(grade);
  expect((input() as HTMLTextAreaElement).value).toContain("先不要寫入成績");
  expect(startRun).not.toHaveBeenCalled();
});

it("shows the conversation alone until an exam is open", async () => {
  await renderScreen({ path: "/agent" });
  expect(input()).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "關閉" })).not.toBeInTheDocument();
});

it("keeps the conversation usable next to an exam that cannot be opened", async () => {
  const { startRun } = await renderScreen({ path: "/agent?exam=missing" });
  expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
  say("Hello");
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  expect(startRun.mock.calls[0][2]).toMatchObject({ pageContext: undefined, modelOverride: undefined });
});

it("keeps what is typed in the conversation when the exam closes", async () => {
  await renderScreen();
  fireEvent.change(input(), { target: { value: "Half a sentence" } });
  const box = input();
  fireEvent.click(screen.getByRole("button", { name: "關閉" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "關閉" })).not.toBeInTheDocument());
  expect(input()).toBe(box);
  expect(box).toHaveValue("Half a sentence");
});

it("tells the agent which exam and question are open", async () => {
  const { startRun } = await renderScreen({ exam: { questions: [examQuestion("q1"), examQuestion("q2")] }, path: "/agent?exam=c1&question=q2" });
  say("Check this");
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  expect(startRun.mock.calls[0]).toEqual([
    SESSION_ID,
    "Check this",
    expect.objectContaining({
      pageContext: {
        path: "/agent",
        segments: [
          { type: "contest", label: "期中考", ids: { contest_id: "c1" } },
          { type: "problem", label: "第 2 題", ids: { question_id: "q2" } },
        ],
      },
    }),
  ]);
});

it("saves the question before the message goes out", async () => {
  const { server, startRun } = await renderScreen();
  let release = () => {};
  server.control.hold = new Promise((resolve) => (release = resolve));
  editPrompt("Just typed");
  say("Check this");
  await waitFor(() => expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Just typed" } }]));
  await act(async () => {});
  expect(startRun).not.toHaveBeenCalled();
  release();
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(input()).toHaveValue(""));
});

it("sends nothing when the question cannot be saved", async () => {
  const { server, startRun } = await renderScreen();
  server.control.refuse = { status: 400, message: "題目已鎖定" };
  editPrompt("Just typed");
  say("Check this");
  expect(await screen.findByText("訊息沒有送出")).toBeInTheDocument();
  expect(screen.getByText("題目已鎖定")).toBeInTheDocument();
  expect(startRun).not.toHaveBeenCalled();
  expect(input()).toHaveValue("Check this");

  server.control.refuse = null;
  await waitFor(() => expect(screen.getByRole("button", { name: "送出" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "送出" }));
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
});

it("saves the question before an answer goes out", async () => {
  const submitRunAnswer = vi.fn(async () => agentRun("running", { kind: "resume" }));
  const { server } = await renderScreen({
    agent: {
      activeRun: agentRun("awaiting_user_answer", { questionPayload: { question: "Which one?", input_type: "text" } }),
      base: { submitRunAnswer },
    },
  });
  server.control.refuse = { status: 400, message: "題目已鎖定" };
  editPrompt("Just typed");
  say("The first");
  expect(await screen.findByText("回答沒有送出")).toBeInTheDocument();
  expect(submitRunAnswer).not.toHaveBeenCalled();
});

it("asks before going back to the classrooms drops unsaved changes", async () => {
  await renderScreen({ exam: { contest: { has_exam_attempts: true } } });
  editPrompt("Unsaved");
  const goBack = async () => {
    fireEvent.keyDown(screen.getByRole("button", { name: "選單" }), { key: "Enter" });
    fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "回到教室" }));
    return screen.findByRole("alertdialog");
  };
  fireEvent.click(within(await goBack()).getByRole("button", { name: "繼續編輯" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");
  fireEvent.click(within(await goBack()).getByRole("button", { name: "捨棄變更" }));
  expect(await screen.findByText("Classrooms page")).toBeInTheDocument();
});

async function startOver() {
  fireEvent.click(within(await openRestartDialog()).getByRole("button", { name: "重新開始" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
}

it("does not start over while a message is still being prepared", async () => {
  const { server, startRun } = await renderScreen();
  let release = () => {};
  server.control.hold = new Promise((resolve) => (release = resolve));
  editPrompt("Just typed");
  say("Check this");
  const restart = await openAdvanced();
  expect(restart).toBeDisabled();
  expect(startRun).not.toHaveBeenCalled();
  release();
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
});

it("keeps unsaved changes when the conversation starts over", async () => {
  await renderScreen({ exam: { contest: { has_exam_attempts: true } } });
  editPrompt("Unsaved");
  await startOver();
  expect(await screen.findByText("Unsaved")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "儲存變更" })).toBeInTheDocument();
});

it("switches between settings and paper without clearing the message draft", async () => {
  await renderScreen();
  fireEvent.change(input(), { target: { value: "加一道題" } });
  fireEvent.click(await screen.findByRole("button", { name: "考試設定" }));
  fireEvent.click(await screen.findByRole("button", { name: "設計考卷" }, { timeout: 10000 }));
  expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
  expect(input()).toHaveValue("加一道題");
});

it("sends only the contest context when configuring the exam", async () => {
  const { startRun } = await renderScreen({ path: "/agent?workbench=exam&exam=c1&question=q1" });
  await screen.findByRole("button", { name: "設計考卷" }, { timeout: 10000 });
  say("設定考試");
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  expect(startRun.mock.calls[0][2]).toMatchObject({
    pageContext: { segments: [{ type: "contest", label: "期中考", ids: { contest_id: "c1" } }] },
  });
});

it("shows proposed exam fields without applying anything before approval", () => {
  const onSubmit = vi.fn();
  render(<ExamApproval request={{
    actions: [{ name: "qjudge_contest_manager", arguments: {
      action: "create", classroom_id: "room-1", name: "期末考", contest_type: "paper_exam",
      cheat_detection_enabled: false,
    } }],
    allowedDecisions: ["approve", "reject"],
  }} onSubmit={onSubmit} />);
  expect(screen.getByText("期末考")).toBeInTheDocument();
  expect(screen.getByText("已停用")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "建立考試" }));
  expect(onSubmit).toHaveBeenCalledWith("approve");
});

it("keeps an explicit settings link when an earlier paper review is restored", async () => {
  await renderScreen({
    path: "/agent?workbench=exam&exam=c1",
    agent: { activeRun: agentRun("awaiting_approval", {
      approvalPayload: { action_requests: [
        { name: "qjudge_exam", args: { action: "update", contest_id: "c1", question_id: "q1", score: 8 } },
      ] },
      pauseSequence: 2, lastEventSeq: 2,
    }) },
  });
  expect(await screen.findByRole("button", { name: "設計考卷" }, { timeout: 10000 })).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "檢視修改" }));
  const bar = await screen.findByRole("region", { name: "決定這項修改" }, { timeout: 5000 });
  expect(within(bar).getByRole("button", { name: "套用" })).toBeInTheDocument();
});
