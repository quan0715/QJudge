import { useLayoutEffect } from "react";
import { act, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ChatRun } from "@/core/types/chatbot.types";
import "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import { useCopilot } from "@copilot";
import { agentRun, createFakeAgent, type FakeAgentOptions } from "../__stories__/agentConversation.fixtures";
import { AgentCopilotBoundary } from "../contexts/AgentCopilotProvider";
import { useAgentSend } from "./useAgentSend";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

type Prepare = () => Promise<Record<string, unknown>>;

/** A pane with nothing but `useAgentSend`; it can go away while the conversation stays. */
async function renderSend(options: FakeAgentOptions, prepare: Prepare = async () => ({})) {
  const { repository, transport } = createFakeAgent(options);
  const latest: { isReady: boolean; send?: ReturnType<typeof useAgentSend> } = { isReady: false };
  function Pane() {
    const { activeSession } = useCopilot();
    const value = useAgentSend({ prepare, reply: async () => ({ undeliveredMessage: null }) });
    useLayoutEffect(() => {
      latest.isReady = activeSession.status === "ready";
      latest.send = value;
    });
    return null;
  }
  const page = (isShown: boolean) => (
    <ToastProvider>
      <AgentCopilotBoundary repository={repository} transport={transport} ownerKey="7">
        {isShown && <Pane />}
      </AgentCopilotBoundary>
    </ToastProvider>
  );
  const { rerender } = render(page(true));
  await waitFor(() => expect(latest.isReady).toBe(true));
  return {
    isSending: () => latest.send?.sending,
    pendingText: () => latest.send?.pendingText,
    /** The promise is wrapped, or `act` would wait for it and hold back its renders. */
    start: async (text: string) => {
      const result = { accepted: undefined as Promise<boolean> | undefined };
      await act(async () => {
        result.accepted = latest.send?.send(text);
        result.accepted?.catch(() => undefined);
      });
      return result;
    },
    leave: () => rerender(page(false)),
  };
}

it("reports a message that arrived although the pane went away meanwhile", async () => {
  let arrive = (_run: ChatRun) => {};
  const startRun = vi.fn(() => new Promise<ChatRun>((resolve) => (arrive = resolve)));
  const { start, leave } = await renderSend({ base: { startRun } });
  const { accepted } = await start("檢查期中考");
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  leave();
  await act(async () => arrive(agentRun("running")));
  await expect(accepted).resolves.toBe(true);
});

it("reports a message that never went out when the pane went away before", async () => {
  const startRun = vi.fn();
  let fail = () => {};
  const { start, leave } = await renderSend(
    { base: { startRun } },
    () => new Promise((_resolve, reject) => (fail = () => reject(new Error("The page was replaced")))),
  );
  const { accepted } = await start("檢查期中考");
  leave();
  await act(async () => fail());
  await expect(accepted).resolves.toBe(false);
  expect(startRun).not.toHaveBeenCalled();
});

it("can send again after something unexpected went wrong", async () => {
  const startRun = vi.fn(async () => agentRun("running"));
  const prepare = vi
    .fn<Prepare>()
    .mockImplementationOnce(() => {
      throw new Error("unexpected");
    })
    .mockResolvedValue({});
  const { start, isSending } = await renderSend({ base: { startRun } }, prepare);
  const first = await start("第一次");
  await expect(first.accepted).rejects.toThrow("unexpected");
  await waitFor(() => expect(isSending()).toBe(false));
  const second = await start("第二次");
  await expect(second.accepted).resolves.toBe(true);
  expect(startRun).toHaveBeenCalledTimes(1);
});

it("shows the teacher's text before the workspace save and refuses duplicate sends", async () => {
  let save = () => {};
  const saving = new Promise<void>((resolve) => (save = resolve));
  const startRun = vi.fn(async () => agentRun("running"));
  const { start, pendingText } = await renderSend({ base: { startRun } }, async () => {
    await saving;
    return {};
  });
  const first = await start("檢查考卷");
  expect(pendingText()).toBe("檢查考卷");
  const duplicate = await start("檢查考卷");
  await expect(duplicate.accepted).resolves.toBe(false);
  expect(startRun).not.toHaveBeenCalled();
  expect(pendingText()).toBe("檢查考卷");
  await act(async () => save());
  await expect(first.accepted).resolves.toBe(true);
  expect(startRun).toHaveBeenCalledTimes(1);
  expect(pendingText()).toBeNull();
});

it("does not dispatch after the conversation changed during preparation", async () => {
  let save = () => {};
  const startRun = vi.fn();
  const { start, leave } = await renderSend(
    { base: { startRun } },
    () => new Promise((resolve) => (save = () => resolve({}))),
  );
  const { accepted } = await start("檢查考卷");
  leave();
  await act(async () => save());
  await expect(accepted).resolves.toBe(false);
  expect(startRun).not.toHaveBeenCalled();
});
