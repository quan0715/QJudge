import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import { httpClient } from "@/infrastructure/api/http.client";
import agentSessionRepository, {
  agentActivityRepository as api,
  type AgentTask,
} from "@/infrastructure/api/repositories/agentSession.repository";
import { openRestartDialog } from "../__tests__/restart";
import { createFakeAgent, SESSION_ID, storedMessage } from "../__stories__/agentConversation.fixtures";
import { createExamServer } from "../__stories__/examServer.fixtures";
import { taskReplies, taskSearch } from "../domain/tasks";
import AgentScreen from "../screens/AgentScreen";
import { AgentCopilotProvider } from "./AgentCopilotProvider";
import { AgentActivityProvider } from "./AgentActivityProvider";

vi.mock("react-i18next", async (original) => original());
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 7 } }) }));

const task: AgentTask = {
  session_id: "11111111-1111-1111-1111-111111111111", run_id: "22222222-2222-2222-2222-222222222222",
  kind: "translate", title: "翻譯第 2 題", status: "completed", model_id: "test",
  created_at: "2026-12-25T01:00:00Z", updated_at: "2026-12-25T02:00:00Z",
};
const prefs = { instructions: "用繁體中文", tokens_today: 120, token_limit: 3000 };
const input = () => screen.getByRole("textbox", { name: "訊息" });
beforeEach(async () => {
  await i18n.changeLanguage("zh-TW");
  HTMLElement.prototype.scrollTo = vi.fn();
  const main = createFakeAgent({ messages: [storedMessage(1, "user", "主對話")] });
  vi.spyOn(agentSessionRepository, "open").mockImplementation(() => main.repository.open());
  vi.spyOn(api, "list").mockResolvedValue([task]);
  vi.spyOn(api, "preferences").mockResolvedValue(prefs);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function open(path = "/agent") {
  const client = new QueryClient();
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AgentActivityProvider>
            <AgentCopilotProvider><AgentScreen /></AgentCopilotProvider>
          </AgentActivityProvider>
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return client;
}

async function openTasks() {
  const t = i18n.getFixedT("zh-TW", "agent");
  const rail = await screen.findByRole("navigation", { name: t("workspaceLink") });
  fireEvent.click(within(rail).getByRole("button", { name: t("tasks.tasks") }));
  return within(await screen.findByRole("complementary", { name: t("tasks.tasks") }));
}

function setViewportWidth(width: number) {
  const matchMedia = window.matchMedia;
  vi.stubGlobal("matchMedia", (query: string) => {
    const media = matchMedia(query);
    const bounds = /^\((min|max)-width:\s*(\d+)px\)$/.exec(query);
    if (!bounds) return media;
    const limit = Number(bounds[2]);
    return { ...media, matches: bounds[1] === "min" ? width >= limit : width <= limit };
  });
}

it.each([390, 672])("opens tasks from Xiaomi in a dialog at %ipx and preserves the draft on close", async (width) => {
  setViewportWidth(width);
  const t = i18n.getFixedT("zh-TW", "agent");
  const draft = "幫我保留原文\n再翻譯第二題";
  open();
  await screen.findByText("主對話");
  fireEvent.change(input(), { target: { value: draft } });
  fireEvent.click(screen.getByRole("button", { name: t("tasks.tasks") }));
  const dialog = await screen.findByRole("dialog", { name: t("tasks.tasks") });
  expect(await within(dialog).findByRole("button", { name: task.title })).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: t("tasks.close") }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(screen.getByText("主對話")).toBeVisible();
  expect(input()).toHaveValue(draft);
});

it.each([673, 900])("uses the rail for tasks at %ipx and keeps the desktop avatar interactive", async (width) => {
  setViewportWidth(width);
  const t = i18n.getFixedT("zh-TW", "agent");
  const draft = "檢查配分";
  open();
  await screen.findByText("主對話");
  const composer = input();
  fireEvent.change(composer, { target: { value: draft } });
  fireEvent.click(screen.getByRole("button", { name: t("poke") }));
  expect(screen.getByText(t("here"))).toBeVisible();
  expect(composer).toBeVisible();
  const tasks = await openTasks();
  expect(await tasks.findByRole("button", { name: task.title })).toBeVisible();
  expect(composer).not.toBeVisible();
  fireEvent.click(tasks.getByRole("button", { name: t("tasks.close") }));
  expect(await screen.findByText("主對話")).toBeVisible();
  expect(input()).toHaveValue(draft);
});

it.each([390, 1280])("keeps preferences in the menu without another task list at %ipx", async (width) => {
  setViewportWidth(width);
  const { dialog, t } = await openPreferences();
  fireEvent.click(dialog.getByRole("button", { name: t("tasks.close") }));
  await waitFor(() => expect(input()).toBeEnabled());
});

it("announces a review beside Xiaomi while the teacher is typing and leaves Send available", async () => {
  vi.mocked(api.list).mockResolvedValue([{ ...task, status: "running" }]);
  const client = open();
  await screen.findByText(i18n.t("agent:tasks.working", { number: 1 }));
  fireEvent.change(input(), { target: { value: "謝謝" } });
  await act(async () => {
    client.setQueryData(["xiaomi", "7", "tasks"], [{ ...task, status: "awaiting_approval" }]);
  });
  expect(await screen.findByText("翻譯 · 等你審核")).toBeVisible();
  expect(screen.getByText("翻譯 · 等你審核").closest('[role="status"]')).not.toBeNull();
  expect(screen.queryByRole("button", { name: "查看" })).toBeNull();
  expect(input()).toHaveValue("謝謝");
  expect(screen.getByRole("button", { name: "送出" })).toBeEnabled();
});

function mockTaskDetail() {
  return vi.spyOn(httpClient, "get").mockImplementation(async () => new Response(JSON.stringify({
    session_id: task.session_id, active_run: null, created_at: task.created_at, updated_at: task.updated_at,
    messages: [{ session_id: task.session_id, ordinal: 1, run_id: null, role: "user", content: "任務內容",
      metadata: {}, created_at: task.created_at }],
  })));
}

it("retries the current task in place without opening a second task list", async () => {
  const t = i18n.getFixedT("zh-TW", "agent");
  const failed: AgentTask = { ...task, status: "failed" };
  vi.mocked(api.list).mockResolvedValue([failed]);
  const retry = vi.spyOn(api, "retry").mockImplementation(async () => {
    vi.mocked(api.list).mockResolvedValue([task]);
    return task;
  });
  const get = mockTaskDetail();
  open("/agent" + taskSearch(failed));
  await screen.findByText("任務內容");
  const draft = "保留我的問題";
  fireEvent.change(input(), { target: { value: draft } });
  const rail = screen.getByRole("navigation", { name: t("workspaceLink") });
  expect(screen.getByRole("button", { name: t("tasks.tasks") })).toBe(
    within(rail).getByRole("button", { name: t("tasks.tasks") }),
  );
  get.mockClear();
  fireEvent.click(await screen.findByRole("button", { name: t("tasks.retry") }));
  await waitFor(() => expect(retry).toHaveBeenCalledWith(failed.session_id, failed.run_id));
  await waitFor(() => expect(get).toHaveBeenCalledWith("/api/v1/ai/agent-session/tasks/" + task.session_id + "/", expect.anything()));
  expect(await screen.findByText("任務內容")).toBeVisible();
  expect(input()).toHaveValue(draft);
});

it("reopens task detail with a separate message cursor and restores the unsent primary draft", async () => {
  const get = mockTaskDetail();
  open();
  await screen.findByText("主對話");
  fireEvent.change(input(), { target: { value: "沒送出的話" } });
  await openTasks();
  fireEvent.click(await screen.findByRole("button", { name: task.title }));
  expect(await screen.findByText("任務內容")).toBeVisible();
  expect(get).toHaveBeenCalledWith("/api/v1/ai/agent-session/tasks/" + task.session_id + "/", expect.anything());
  expect(input()).toHaveValue("");
  expect(screen.queryByText("主對話")).toBeNull();
  fireEvent.change(input(), { target: { value: "任務草稿" } });
  const t = i18n.getFixedT("zh-TW", "agent");
  fireEvent.keyDown(screen.getByRole("button", { name: t("menu") }), { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.queryByRole("menuitem", { name: t("restart") })).toBeNull();
  fireEvent.click(menu.getByRole("menuitem", { name: t("tasks.preferences") }));
  const settings = within(await screen.findByRole("dialog"));
  expect(settings.queryByRole("button", { name: t("advanced") })).toBeNull();
  expect(settings.queryByRole("button", { name: t("restart") })).toBeNull();
  fireEvent.click(settings.getByRole("button", { name: t("tasks.close") }));
  await waitFor(() => expect(input()).toHaveValue("任務草稿"));
  fireEvent.click(screen.getByRole("button", { name: "回到小米" }));
  expect(await screen.findByText("主對話")).toBeVisible();
  expect(input()).toHaveValue("沒送出的話");
  await openTasks();
  fireEvent.click(await screen.findByRole("button", { name: task.title }));
  await screen.findByText("任務內容");
  expect(input()).toHaveValue("任務草稿");
});

it("directs teachers to chat when Xiaomi has no tasks and offers no assignment form", async () => {
  vi.mocked(api.list).mockResolvedValue([]);
  open();
  await screen.findByText("主對話");
  fireEvent.change(input(), { target: { value: "幫我改題" } });
  const dialog = await openTasks();
  expect(await dialog.findByText(/直接在聊天裡告訴我/)).toBeVisible();
  expect(dialog.queryByRole("textbox")).toBeNull();
  expect(dialog.queryByRole("combobox")).toBeNull();
  expect(dialog.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(dialog.getByRole("button", { name: "關閉" }));
  await waitFor(() => expect(input()).toHaveValue("幫我改題"));
});

async function openPreferences() {
  const t = i18n.getFixedT("zh-TW", "agent");
  open();
  await screen.findByText("主對話");
  fireEvent.keyDown(screen.getByRole("button", { name: t("menu") }), { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.queryByRole("menuitem", { name: t("tasks.tasks") })).toBeNull();
  fireEvent.click(menu.getByRole("menuitem", { name: t("tasks.preferences") }));
  const dialog = within(await screen.findByRole("dialog"));
  const instructions = await dialog.findByRole("textbox");
  expect(instructions).toHaveValue(prefs.instructions);
  return { dialog, instructions, t };
}

it("only restarts the current main conversation after an explicit, single confirmation", async () => {
  const next = createFakeAgent();
  next.state.sessionId = "fresh";
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  const reset = vi.spyOn(agentSessionRepository, "restart").mockImplementation(async () => {
    await wait;
    vi.mocked(agentSessionRepository.open).mockImplementation(() => next.repository.open());
    return next.repository.open();
  });
  const save = vi.spyOn(api, "save");
  const cancel = vi.spyOn(api, "cancel");
  const { dialog, t } = await openPreferences();
  expect(dialog.queryByRole("button", { name: t("restart") })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: t("advanced") }));
  fireEvent.click(await dialog.findByRole("button", { name: t("restart") }));
  const confirmation = await screen.findByRole("alertdialog", { name: t("restartTitle") });
  expect(confirmation).toHaveAccessibleDescription(t("restartBody"));
  expect(reset).not.toHaveBeenCalled();
  const confirm = within(confirmation).getByRole("button", { name: t("restart") });
  fireEvent.click(confirm);
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  fireEvent.keyDown(confirmation, { key: "Escape" });
  expect(confirmation).toBeVisible();
  expect(reset).toHaveBeenCalledTimes(1);
  expect(reset).toHaveBeenCalledWith(SESSION_ID);
  await act(async () => release());
  expect(await screen.findByRole("heading", { name: t("welcome") })).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  await openTasks();
  expect(await screen.findByRole("button", { name: task.title })).toBeVisible();
  expect(cancel).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

it("offers recovery when neither the main conversation nor preferences can load", async () => {
  vi.mocked(agentSessionRepository.open).mockRejectedValue(new Error("offline"));
  vi.mocked(api.preferences).mockRejectedValue(new Error("offline"));
  const reset = vi.spyOn(agentSessionRepository, "restart").mockRejectedValue(new Error("offline"));
  const t = i18n.getFixedT("zh-TW", "agent");
  open();
  await screen.findByRole("button", { name: t("reload") });
  const dialog = await openRestartDialog();
  fireEvent.click(within(dialog).getByRole("button", { name: t("restart") }));
  expect(await screen.findByText(t("restartFailed"))).toBeVisible();
  expect(reset).toHaveBeenCalledWith(null);
});

it("edits personal instructions without showing daily usage when no limit is configured", async () => {
  const unlimited = { ...prefs, token_limit: 0 };
  vi.mocked(api.preferences).mockResolvedValue(unlimited);
  const save = vi.spyOn(api, "save").mockResolvedValue({ ...unlimited, instructions: "英文" });
  const { dialog, instructions, t } = await openPreferences();
  expect(dialog.queryByText(prefs.tokens_today.toLocaleString(), { exact: false })).not.toBeInTheDocument();
  fireEvent.change(instructions, { target: { value: "英文" } });
  fireEvent.click(dialog.getByRole("button", { name: t("tasks.save") }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ instructions: "英文" }));
});

it("shows both usage and the configured daily limit in preferences", async () => {
  const { dialog } = await openPreferences();
  const usage = dialog.getByText(prefs.tokens_today.toLocaleString(), { exact: false });
  expect(usage).toBeVisible();
  expect(usage).toHaveTextContent(prefs.token_limit.toLocaleString());
});

it("opens the assigned question without following a model-supplied URL", () => {
  expect(taskSearch({ ...task, page_context: { path: "/login", segments: [
    { type: "contest", label: "期中考", ids: { contest_id: "c1" } },
    { type: "problem", label: "第二題", ids: { question_id: "q2" } },
  ] } })).toBe("?task=" + task.session_id + "&exam=c1&question=q2");
});

it("requires confirmation to cancel a running task, then allows a retry", async () => {
  vi.mocked(api.list).mockResolvedValueOnce([{ ...task, status: "running" }])
    .mockResolvedValue([{ ...task, status: "cancelled" }]);
  const cancel = vi.spyOn(api, "cancel").mockResolvedValue({ id: task.run_id, status: "cancelled" } as Awaited<ReturnType<typeof api.cancel>>);
  const retry = vi.spyOn(api, "retry").mockResolvedValue(task);
  open();
  await screen.findByText("主對話");
  const dialog = await openTasks();
  fireEvent.click(await dialog.findByRole("button", { name: "停止任務" }));
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "確認停止" }));
  await waitFor(() => expect(cancel).toHaveBeenCalledWith(task.run_id));
  fireEvent.click(await dialog.findByRole("button", { name: "再試一次" }));
  await waitFor(() => expect(retry).toHaveBeenCalledWith(task.session_id, expect.any(String)));
});

it("reopens a paused task on a fresh device and keeps a teacher's review edit when switching chats", async () => {
  const exam = createExamServer();
  const assigned: AgentTask = {
    ...task, kind: "revise", status: "awaiting_approval",
    page_context: { path: "/agent", segments: [{ type: "contest", label: "期中考", ids: { contest_id: "c1" } }] },
  };
  vi.mocked(api.list).mockResolvedValue([assigned]);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(input instanceof Request ? input.url : String(input), location.origin).pathname;
    if (!path.endsWith("/tasks/" + task.session_id + "/")) return exam.fetch(input, init);
    return Promise.resolve(Response.json({
      session_id: assigned.session_id, created_at: assigned.created_at, updated_at: assigned.updated_at,
      active_run: { ...assigned, kind: "chat", last_sequence: 12,
        pause_payload: { action_requests: [{ name: "qjudge_exam", args: {
          action: "update", contest_id: "c1", question_id: "q1", score: 6, expected_revision: "revision",
        } }] } },
      messages: [{ session_id: task.session_id, ordinal: 1, run_id: null, role: "user", content: "修正配分",
        metadata: {}, created_at: task.created_at }],
    }));
  });
  open("/agent" + taskSearch(assigned));
  const score = () => screen.findByRole("spinbutton", { name: "配分" });
  await screen.findByRole("region", { name: "決定這項修改" });
  expect(await score()).toHaveValue(6);
  fireEvent.change(await score(), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", { name: "回到小米" }));
  await screen.findByText("主對話");
  await openTasks();
  fireEvent.click(await screen.findByRole("button", { name: assigned.title }));
  await screen.findByRole("region", { name: "決定這項修改" });
  expect(await score()).toHaveValue(8);
  expect(exam.saves).toEqual([]);
});

it("shows how to recover when the task authorization expired", async () => {
  vi.mocked(api.list).mockResolvedValue([{ ...task, status: "failed", error_code: "MCP_AUTH_FAILED" }]);
  open();
  const tasks = await openTasks();
  expect(await tasks.findByText(/授權已過期/)).toBeVisible();
  expect(tasks.getByRole("button", { name: "再試一次" })).toBeEnabled();
});

it("restores completed answers inline, keeps them through incremental polls and isolates new runs", async () => {
  const finished = { ...task, parent_session_id: SESSION_ID, result_text: "Use **recursion** here." };
  const other = { ...finished, parent_session_id: "earlier", session_id: "other", result_text: "old thread" };
  vi.mocked(api.list).mockResolvedValueOnce([finished, other])
    .mockResolvedValueOnce([{ ...finished, result_text: undefined }])
    .mockResolvedValue([{ ...finished, status: "running", run_id: "next", result_text: undefined }]);
  const client = open();
  expect(await screen.findByText("recursion")).toBeVisible();
  expect(screen.queryByText("old thread")).toBeNull();
  fireEvent.change(input(), { target: { value: "在主對話繼續寫" } });
  const queryKey = ["xiaomi", "7", "tasks"];
  await act(async () => { await client.refetchQueries({ queryKey }); });
  expect(api.list).toHaveBeenLastCalledWith(task.updated_at);
  expect(client.getQueryData(queryKey)).toMatchObject([{ result_text: finished.result_text }]);
  expect(screen.getAllByText("recursion")).toHaveLength(1);
  await act(async () => { await client.refetchQueries({ queryKey }); });
  await waitFor(() => expect(screen.queryByText("recursion")).toBeNull());
  expect(input()).toHaveValue("在主對話繼續寫");
});

it("retries a failed task from chat without losing the draft or creating duplicate work", async () => {
  const failed: AgentTask = { ...task, status: "failed", parent_session_id: SESSION_ID };
  const next: AgentTask = { ...failed, status: "queued", run_id: "next" };
  vi.mocked(api.list).mockResolvedValue([failed]);
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => { resume = resolve; });
  const retry = vi.spyOn(api, "retry").mockRejectedValueOnce(new Error("lost response"))
    .mockImplementation(async () => {
      await gate;
      vi.mocked(api.list).mockResolvedValue([{ ...next, status: "completed", result_text: "A stack" }]);
      return next;
    });
  const t = i18n.getFixedT("zh-TW", "agent");
  open();
  const button = await screen.findByRole("button", { name: t("tasks.retry") });
  fireEvent.change(input(), { target: { value: "接著出題" } });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toBeVisible();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(retry).toHaveBeenCalledTimes(2);
  expect(retry.mock.calls[0]).toEqual([failed.session_id, expect.any(String)]);
  expect(retry.mock.calls[1]).toEqual(retry.mock.calls[0]);
  await act(async () => resume());
  expect(await screen.findByText("A stack")).toBeVisible();
  expect(input()).toHaveValue("接著出題");
  expect(screen.getByText("主對話")).toBeVisible();
});

it("presents consecutive questions from the same run with independent answers", async () => {
  const waiting: AgentTask = {
    ...task, parent_session_id: SESSION_ID, status: "awaiting_user_answer",
    pending_question: { question: "保留程式碼？", input_type: "choice", options: ["保留", "移除"], pause_sequence: 3 },
  };
  vi.mocked(api.list).mockResolvedValueOnce([waiting]).mockResolvedValueOnce([{
    ...waiting, pending_question: { question: "保留原文？", input_type: "choice", options: ["保留", "移除"], pause_sequence: 8 },
  }]).mockResolvedValue([{ ...task, parent_session_id: SESSION_ID, result_text: "A queue" }]);
  const answer = vi.spyOn(api, "answer").mockResolvedValue();
  open();
  fireEvent.click(await screen.findByRole("button", { name: "保留" }));
  await screen.findByText("保留原文？");
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(await screen.findByText("A queue")).toBeVisible();
  expect(answer.mock.calls).toEqual([[task.run_id, "保留", 3], [task.run_id, "移除", 8]]);
});

it("answers a background choice once without interrupting the main draft", async () => {
  const waiting: AgentTask = {
    ...task, parent_session_id: SESSION_ID, status: "awaiting_user_answer",
    pending_question: { question: "要翻譯哪一題？", input_type: "choice", options: ["第 1 題", "第 2 題"], pause_sequence: 12 },
  };
  vi.mocked(api.list).mockResolvedValueOnce([waiting])
    .mockResolvedValue([{ ...task, parent_session_id: SESSION_ID, result_text: "A stack" }]);
  const answer = vi.spyOn(api, "answer").mockResolvedValue();
  open();
  const choice = await screen.findByRole("button", { name: "第 2 題" });
  fireEvent.change(input(), { target: { value: "接著出題" } });
  fireEvent.click(choice);
  fireEvent.click(choice);
  expect(await screen.findByText("A stack")).toBeVisible();
  expect(answer).toHaveBeenCalledTimes(1);
  expect(answer).toHaveBeenCalledWith(task.run_id, "第 2 題", 12);
  expect(screen.queryByText("要翻譯哪一題？")).toBeNull();
  expect(input()).toHaveValue("接著出題");
});

it("keeps a failed text answer available for retry, then shows a friendly step-limit notice", async () => {
  const waiting: AgentTask = {
    ...task, parent_session_id: SESSION_ID, status: "awaiting_user_answer",
    pending_question: { question: "翻成哪一種語言？", input_type: "text", pause_sequence: 6 },
  };
  vi.mocked(api.list).mockResolvedValue([waiting]);
  const answer = vi.spyOn(api, "answer").mockRejectedValueOnce(new Error("network")).mockResolvedValue();
  open();
  const reply = await screen.findByRole("textbox", { name: "回覆這個問題" });
  fireEvent.change(reply, { target: { value: "英文" } });
  fireEvent.click(screen.getByRole("button", { name: "回覆這個問題" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "回覆這個問題" })).toHaveValue("英文");
  vi.mocked(api.list).mockResolvedValue([{ ...task, parent_session_id: SESSION_ID, status: "failed", error_code: "AGENT_STEP_LIMIT" }]);
  fireEvent.click(screen.getByRole("button", { name: "回覆這個問題" }));
  expect(await screen.findByText(i18n.getFixedT("zh-TW", "agent")("problem.stepLimit"))).toBeVisible();
  expect(answer).toHaveBeenLastCalledWith(task.run_id, "英文", 6);
});

it("anchors each answer once, even when older messages restore delegation tools", () => {
  const text = "The first item is removed first.";
  const messages = [
    { id: "first", role: "assistant" as const, createdAt: new Date(task.created_at), parts: [] },
    { id: "second", role: "user" as const, createdAt: new Date(Date.parse(task.updated_at) + 1000), parts: [] },
  ];
  const done = { ...task, result_text: text };
  const rows = taskReplies(messages, [[task.session_id], []], [done, done], SESSION_ID);
  expect(rows.get(0)).toMatchObject([{ text }]);
  expect(rows.has(1)).toBe(false);
  const delivered = { ...messages[0], parts: [{ type: "text" as const, text }] };
  expect(taskReplies([delivered], [[task.session_id]], [done], SESSION_ID).size).toBe(0);
  const internal = { ...task, result_text: "## SESSION INTENT\nprivate\n## SUMMARY\nnotes\n## NEXT STEPS\nmore" };
  expect(taskReplies(messages, [[task.session_id], []], [internal], SESSION_ID).get(0)?.[0].text).toBe("");
});
