import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { CopilotMessage } from "@copilot";
import { useMessageHistory } from "./useMessageHistory";

const { session, getLatest } = vi.hoisted(() => ({
  session: { id: "s", data: { messages: [] as CopilotMessage[] } },
  getLatest: vi.fn(),
}));

vi.mock("@copilot", () => ({ useCopilot: () => ({ activeSession: session }) }));
vi.mock("../contexts/agentSession", () => ({ useAgentSession: () => ({ getLatest }) }));
vi.mock("@/shared/contexts", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

function reply(text: string): CopilotMessage {
  return { id: "s:1", role: "assistant", createdAt: new Date(0), parts: [{ type: "text", text }] };
}

it("keeps streaming the same reply after catch-up finds an active run, then fills in a missed ending", async () => {
  session.data.messages = [reply("草稿")];
  getLatest.mockResolvedValueOnce({ sessionId: "s", messages: session.data.messages, isRunActive: true });
  const { result, rerender } = renderHook(useMessageHistory);
  await act(() => result.current.catchUp());

  session.data.messages = [reply("草稿已完成")];
  rerender();
  expect(result.current.messages).toEqual([reply("草稿已完成")]);

  getLatest.mockResolvedValueOnce({ sessionId: "s", messages: [reply("草稿已完成，請審核")], isRunActive: false });
  await act(() => result.current.catchUp());
  expect(result.current.messages).toEqual([reply("草稿已完成，請審核")]);
});
