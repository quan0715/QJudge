import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n";
import { qJudgeCopilotModelCatalog } from "@/infrastructure/copilot/qJudgeCopilotDependencies";
import agentSessionRepository from "@/infrastructure/api/repositories/agentSession.repository";
import { ToastProvider } from "@/shared/contexts";
import { createFakeAgent, storedMessage } from "../__stories__/agentConversation.fixtures";
import AgentScreen from "../screens/AgentScreen";
import { AgentCopilotProvider } from "./AgentCopilotProvider";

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
