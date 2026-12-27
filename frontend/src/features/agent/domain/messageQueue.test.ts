import { describe, expect, it, vi } from "vitest";
import type { CopilotTransport } from "@copilot";
import { createMessageQueue, putBack } from "./messageQueue";
import { createRunCheck } from "./runCheck";

describe("text that comes back to the input", () => {
  it.each([
    ["an empty input", "", "下一件事"],
    ["an input with only blanks", " \n", "下一件事"],
    ["a draft typed meanwhile", "還在打字", "下一件事\n\n還在打字"],
  ])("does not overwrite %s", (_case, draft, expected) => {
    expect(putBack("下一件事", draft)).toBe(expected);
  });
});

describe("what a waiting message belongs to", () => {
  it("is the conversation in which it was written", () => {
    const queue = createMessageQueue();
    queue.add("下一件事");
    expect(queue.isOf("agent-1")).toBe(true);
    queue.follow("agent-1", "nothing");
    queue.follow("agent-2", "nothing");
    expect(queue.isOf("agent-1")).toBe(true);
    expect(queue.isOf("agent-2")).toBe(false);
  });

  it("is a run only after it has waited for one", () => {
    const queue = createMessageQueue();
    queue.add("下一件事");
    queue.follow("agent-1", "nothing");
    expect(queue.waitedFor()).toBe("nothing");
    queue.follow("agent-1", "connection");
    queue.follow("agent-1", "nothing");
    expect(queue.waitedFor()).toBe("connection");
    queue.follow("agent-1", "run");
    queue.follow("agent-1", "connection");
    expect(queue.waitedFor()).toBe("run");
    queue.cancel();
    queue.add("另一件事");
    expect(queue.waitedFor()).toBe("nothing");
  });
});

describe("looking for the current run", () => {
  it("is known from the request to its answer, also when that fails", async () => {
    const answers: { resolve(run: null): void; reject(reason: Error): void }[] = [];
    const transport = {
      getActiveRun: () => new Promise((resolve, reject) => answers.push({ resolve, reject })),
    } as unknown as CopilotTransport;
    const check = createRunCheck();
    const watched = check.watch(transport);
    await check.finished();

    const first = watched.getActiveRun?.("agent-1");
    const second = watched.getActiveRun?.("agent-1");
    const onFinished = vi.fn();
    const finished = check.finished().then(onFinished);
    expect(check.getSnapshot()).toBe(true);
    answers[0].resolve(null);
    await first;
    expect(check.getSnapshot()).toBe(true);
    expect(onFinished).not.toHaveBeenCalled();

    answers[1].reject(new Error("offline"));
    await expect(second).rejects.toThrow("offline");
    await finished;
    expect(check.getSnapshot()).toBe(false);
  });
});
