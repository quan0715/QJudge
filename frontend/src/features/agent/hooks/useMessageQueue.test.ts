import { createElement, StrictMode, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CopilotRunState } from "@copilot";
import { AgentSessionContext, type AgentSessionValue } from "../contexts/agentSession";
import { createMessageQueue } from "../domain/messageQueue";
import { useMessageQueue } from "./useMessageQueue";

type Status = CopilotRunState["status"];

function renderQueue(initial: Status = "streaming", queue = createMessageQueue()) {
  const send = vi.fn(async (_text: string) => true);
  const restoreDraft = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      StrictMode,
      null,
      createElement(AgentSessionContext.Provider, { value: { queue } as unknown as AgentSessionValue }, children),
    );
  const { result, rerender, unmount } = renderHook(
    ({ runStatus }: { runStatus: Status }) => useMessageQueue({ runStatus, send, restoreDraft }),
    { initialProps: { runStatus: initial }, wrapper },
  );
  return {
    queue,
    send,
    restoreDraft,
    unmount,
    current: () => result.current,
    enqueue: (text: string) => {
      let accepted: boolean | undefined;
      act(() => {
        accepted = result.current.enqueue(text);
      });
      return accepted;
    },
    become: (runStatus: Status) => act(async () => rerender({ runStatus })),
  };
}

describe("a waiting message", () => {
  it("goes out once when the assistant is done", async () => {
    const { enqueue, become, current, send, restoreDraft } = renderQueue();
    expect(enqueue("下一件事")).toBe(true);
    expect(current().queued).toBe("下一件事");
    expect(send).not.toHaveBeenCalled();

    await become("ready");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一件事");
    expect(current().queued).toBeNull();

    await become("streaming");
    await become("ready");
    expect(send).toHaveBeenCalledTimes(1);
    expect(restoreDraft).not.toHaveBeenCalled();
  });

  it("is the only one; another is refused", () => {
    const { enqueue, current } = renderQueue();
    enqueue("第一則");
    expect(enqueue("第二則")).toBe(false);
    expect(current().queued).toBe("第一則");
  });

  it.each<Status>(["awaiting-approval", "awaiting-answer", "submitted", "streaming"])(
    "keeps waiting while the run is %s",
    async (status) => {
      const { enqueue, become, current, send, restoreDraft } = renderQueue();
      enqueue("下一件事");
      await become(status);
      expect(current().queued).toBe("下一件事");
      expect(send).not.toHaveBeenCalled();
      expect(restoreDraft).not.toHaveBeenCalled();
    },
  );

  it("goes back to the input when it is taken back, and never out", async () => {
    const { enqueue, become, current, send, restoreDraft } = renderQueue();
    enqueue("下一件事");
    act(() => current().cancel());
    expect(restoreDraft).toHaveBeenCalledExactlyOnceWith("下一件事");
    expect(current().queued).toBeNull();
    await become("ready");
    expect(send).not.toHaveBeenCalled();
  });

  it("goes back to the input when the run failed", async () => {
    const { enqueue, become, current, send, restoreDraft } = renderQueue();
    enqueue("下一件事");
    await become("error");
    expect(restoreDraft).toHaveBeenCalledExactlyOnceWith("下一件事");
    expect(current().queued).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("goes back to the input when it was refused", async () => {
    const { enqueue, become, current, send, restoreDraft } = renderQueue();
    send.mockResolvedValue(false);
    enqueue("下一件事");
    await become("ready");
    expect(send).toHaveBeenCalledTimes(1);
    expect(restoreDraft).toHaveBeenCalledExactlyOnceWith("下一件事");
    expect(current().queued).toBeNull();
  });

  it("cannot be taken back once it is on its way", async () => {
    let arrive = (_accepted: boolean) => {};
    const { enqueue, become, current, send, restoreDraft } = renderQueue();
    send.mockImplementation(() => new Promise((resolve) => (arrive = resolve)));
    enqueue("下一件事");
    await become("ready");
    expect(current()).toMatchObject({ queued: "下一件事", isSending: true });
    act(() => current().cancel());
    await become("error");
    expect(restoreDraft).not.toHaveBeenCalled();
    await act(async () => arrive(true));
    expect(current().queued).toBeNull();
    expect(restoreDraft).not.toHaveBeenCalled();
  });

  it("survives the page and is not sent twice by the next one", async () => {
    const first = renderQueue();
    first.enqueue("下一件事");
    first.unmount();
    const second = renderQueue("streaming", first.queue);
    expect(second.current().queued).toBe("下一件事");
    await second.become("ready");
    expect(second.send).toHaveBeenCalledTimes(1);
    expect(first.send).not.toHaveBeenCalled();
  });
});
