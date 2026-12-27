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
import { createFakeAgent, storedMessage } from "../__stories__/agentConversation.fixtures";
import { createExamServer } from "../__stories__/examServer.fixtures";
import { taskSearch } from "../domain/tasks";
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

it("announces a review beside Xiaomi while the teacher is typing and leaves Send available", async () => {
  vi.mocked(api.list).mockResolvedValue([{ ...task, status: "running" }]);
  const client = open();
  await screen.findByRole("button", { name: /正在幫你做 1 件事/ });
  fireEvent.change(input(), { target: { value: "謝謝" } });
  await act(async () => {
    client.setQueryData(["xiaomi", "7", "tasks"], [{ ...task, status: "awaiting_approval" }]);
  });
  expect(await screen.findByText("翻譯 · 等你審核")).toBeVisible();
  expect(screen.getByRole("button", { name: /1 件等你確認/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: "查看" })).toBeNull();
  expect(input()).toHaveValue("謝謝");
  expect(screen.getByRole("button", { name: "送出" })).toBeEnabled();
});

it("reopens task detail with a separate message cursor and restores the unsent primary draft", async () => {
  const get = vi.spyOn(httpClient, "get").mockImplementation(async () => new Response(JSON.stringify({
    session_id: task.session_id, active_run: null, created_at: task.created_at, updated_at: task.updated_at,
    messages: [{ session_id: task.session_id, ordinal: 1, run_id: null, role: "user", content: "任務內容",
      metadata: {}, created_at: task.created_at }],
  })));
  open();
  await screen.findByText("主對話");
  fireEvent.change(input(), { target: { value: "沒送出的話" } });
  fireEvent.click(await screen.findByRole("button", { name: "小米的任務" }));
  fireEvent.click(await screen.findByRole("button", { name: task.title }));
  expect(await screen.findByText("任務內容")).toBeVisible();
  expect(get).toHaveBeenCalledWith("/api/v1/ai/agent-session/tasks/" + task.session_id + "/", expect.anything());
  expect(input()).toHaveValue("");
  expect(screen.queryByText("主對話")).toBeNull();
  fireEvent.change(input(), { target: { value: "任務草稿" } });
  fireEvent.click(screen.getByRole("button", { name: "回到小米" }));
  expect(await screen.findByText("主對話")).toBeVisible();
  expect(input()).toHaveValue("沒送出的話");
  fireEvent.click(screen.getByRole("button", { name: "小米的任務" }));
  fireEvent.click(await screen.findByRole("button", { name: task.title }));
  await screen.findByText("任務內容");
  expect(input()).toHaveValue("任務草稿");
});

it("directs teachers to chat when Xiaomi has no tasks and offers no assignment form", async () => {
  vi.mocked(api.list).mockResolvedValue([]);
  open();
  await screen.findByText("主對話");
  fireEvent.change(input(), { target: { value: "幫我改題" } });
  fireEvent.keyDown(screen.getByRole("button", { name: "選單" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "小米的任務" }));
  const dialog = within(await screen.findByRole("dialog"));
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
  fireEvent.click(await screen.findByRole("menuitem", { name: t("tasks.preferences") }));
  const dialog = within(await screen.findByRole("dialog"));
  const instructions = await dialog.findByRole("textbox");
  expect(instructions).toHaveValue(prefs.instructions);
  return { dialog, instructions, t };
}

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
  fireEvent.click(await screen.findByRole("button", { name: /正在幫你做 1 件事/ }));
  const dialog = within(await screen.findByRole("dialog"));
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
  fireEvent.click(screen.getByRole("button", { name: /1 件等你確認/ }));
  fireEvent.click(await screen.findByRole("button", { name: assigned.title }));
  await screen.findByRole("region", { name: "決定這項修改" });
  expect(await score()).toHaveValue(8);
  expect(exam.saves).toEqual([]);
});

it("shows how to recover when the task authorization expired", async () => {
  vi.mocked(api.list).mockResolvedValue([{ ...task, status: "failed", error_code: "MCP_AUTH_FAILED" }]);
  open();
  fireEvent.click(await screen.findByRole("button", { name: "小米的任務" }));
  const tasks = within(await screen.findByRole("dialog"));
  expect(await tasks.findByText(/授權已過期/)).toBeVisible();
  expect(tasks.getByRole("button", { name: "再試一次" })).toBeEnabled();
});
