import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n";
import { qJudgeCopilotModelCatalog } from "@/infrastructure/copilot/qJudgeCopilotDependencies";
import agentSessionRepository from "@/infrastructure/api/repositories/agentSession.repository";
import { ToastProvider } from "@/shared/contexts";
import { createFakeAgent, storedMessage } from "../__stories__/agentConversation.fixtures";
import AgentScreen from "../screens/AgentScreen";
import { AgentCopilotProvider, type AgentMemory } from "./AgentCopilotProvider";
import { useAgentSession } from "./agentSession";

vi.mock("react-i18next", async (importOriginal) => importOriginal());
const auth = vi.hoisted(() => ({ user: { id: 7 } }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => auth }));

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("starts afresh when another user signs in on the same page", async () => {
  const listModels = vi.spyOn(qJudgeCopilotModelCatalog, "list").mockResolvedValue([
    { id: "test", displayName: "Test model", isDefault: true },
  ]);
  const open = vi.spyOn(agentSessionRepository, "open");
  const signIn = (id: number, text: string) => {
    auth.user = { id };
    const agent = createFakeAgent({ messages: [storedMessage(1, "user", text)] });
    open.mockImplementation(() => agent.repository.open());
  };
  const page = () => (
    <MemoryRouter>
      <ToastProvider>
        <AgentCopilotProvider>
          <AgentScreen />
        </AgentCopilotProvider>
      </ToastProvider>
    </MemoryRouter>
  );

  signIn(7, "第一位老師的問題");
  const { rerender } = render(page());
  await screen.findByText("第一位老師的問題");
  expect(listModels).not.toHaveBeenCalled();
  expect(screen.queryByText("Test model")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "沒送出的字" } });

  signIn(8, "第二位老師的問題");
  rerender(page());

  expect(await screen.findByText("第二位老師的問題")).toBeInTheDocument();
  expect(screen.queryByText("第一位老師的問題")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("");
});

it("brings a waiting instruction and draft back for review after leaving the agent", async () => {
  auth.user = { id: 7 };
  const memory: AgentMemory = { ownerKey: String(auth.user.id), byTask: new Map() };
  const agent = createFakeAgent({ messages: [storedMessage(1, "user", "檢查考卷")] });
  vi.spyOn(agentSessionRepository, "open").mockImplementation(() => agent.repository.open());
  function Back() {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>返回小米</button>;
  }
  function LeaveWithQueue() {
    const { queue } = useAgentSession();
    const navigate = useNavigate();
    return <button onClick={() => {
      queue.add("待送的要求");
      navigate("/classrooms");
    }}>換教室</button>;
  }
  render(
    <MemoryRouter initialEntries={["/agent"]}>
      <ToastProvider>
        <Routes>
          <Route path="/agent" element={
            <AgentCopilotProvider memory={memory}>
              <AgentScreen />
              <LeaveWithQueue />
            </AgentCopilotProvider>
          } />
          <Route path="/classrooms" element={<Back />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

  await screen.findByText("檢查考卷");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "還在輸入" } });
  fireEvent.click(screen.getByRole("button", { name: "換教室" }));
  fireEvent.click(await screen.findByRole("button", { name: "返回小米" }));
  await screen.findByText("檢查考卷");
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("待送的要求\n\n還在輸入"));
});
