import { afterEach, describe, expect, it, vi } from "vitest";
import { httpClient } from "@/infrastructure/api/http.client";
import agentSessionRepository, { agentActivityRepository as activity, taskSessionRepository } from "./agentSession.repository";

const SESSION_ID = "11111111-1111-1111-1111-111111111111";
const RUN_ID = "22222222-2222-2222-2222-222222222222";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const backendMessage = (sessionId: string, ordinal: number) => ({
  session_id: sessionId,
  ordinal,
  run_id: null,
  role: "user",
  content: `message ${ordinal}`,
  metadata: {},
  created_at: "2026-12-25T00:00:00Z",
});

const pausedRun = {
  run_id: RUN_ID,
  session_id: SESSION_ID,
  status: "awaiting_approval",
  kind: "chat",
  model_id: "model-1",
  last_sequence: 12,
  pause_payload: { action_requests: [{ name: "qjudge_exam", args: { action: "update" } }] },
};

const snapshot = (activeRun: unknown = null) => ({
  session_id: SESSION_ID,
  created_at: "2026-12-25T00:00:00Z",
  updated_at: "2026-12-25T01:00:00Z",
  messages: [backendMessage(SESSION_ID, 1)],
  active_run: activeRun,
});

const failure = (status: number, code: string) =>
  json({ success: false, error: { code, message: "Refused." } }, status);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("agentSessionRepository", () => {
  it("opens the conversation with its active run", async () => {
    const post = vi.spyOn(httpClient, "post").mockResolvedValue(json(snapshot(pausedRun)));

    const opened = await agentSessionRepository.open();

    expect(post.mock.calls[0][0]).toBe("/api/v1/ai/agent-session/");
    expect(opened.session).toMatchObject({
      id: SESSION_ID,
      createdAt: new Date("2026-12-25T00:00:00Z"),
      updatedAt: new Date("2026-12-25T01:00:00Z"),
      messages: [{ id: `${SESSION_ID}:1`, content: "message 1" }],
    });
    expect(opened.activeRun).toMatchObject({
      id: RUN_ID,
      status: "awaiting_approval",
      pauseSequence: 12,
    });
  });

  it("restarts the conversation", async () => {
    const post = vi.spyOn(httpClient, "post").mockResolvedValue(json(snapshot()));

    const restarted = await agentSessionRepository.restart();

    // The page reports a failure itself.
    expect(post).toHaveBeenCalledWith("/api/v1/ai/agent-session/restart/", undefined, {
      suppressGlobalError: true,
    });
    expect(restarted.session.id).toBe(SESSION_ID);
    expect(restarted.activeRun).toBeNull();
  });

  it.each([SESSION_ID, null])("targets only the confirmed conversation (%s)", async (known) => {
    const get = vi.spyOn(httpClient, "get").mockResolvedValue(json({ session_id: SESSION_ID }));
    const post = vi.spyOn(httpClient, "post").mockResolvedValue(json(snapshot()));
    await agentSessionRepository.restart(known);
    if (known) expect(get).not.toHaveBeenCalled();
    else expect(get).toHaveBeenCalledWith("/api/v1/ai/agent-session/identity/", { suppressGlobalError: true });
    expect(post).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/ai/agent-session/restart/", { expected_session_id: SESSION_ID }, { suppressGlobalError: true },
    );
  });

  it("identifies older messages by the conversation the server read them from", async () => {
    const get = vi.spyOn(httpClient, "get").mockResolvedValue(
      json({ messages: [backendMessage("restarted", 1), backendMessage("restarted", 2)] }),
    );

    const messages = await agentSessionRepository.getMessagesBefore(51);

    expect(get.mock.calls[0][0]).toBe("/api/v1/ai/agent-session/messages/?before=51");
    expect(messages.map((message) => message.id)).toEqual(["restarted:1", "restarted:2"]);
  });

  it("submits per-request decisions with the pause they answer", async () => {
    const post = vi.spyOn(httpClient, "post").mockResolvedValue(
      json({ ...pausedRun, status: "queued", kind: "resume" }, 202),
    );
    const decisions = [
      { type: "approve" as const },
      { type: "edit" as const, args: { score: 5 } },
      { type: "reject" as const, message: "再難一點" },
    ];

    const run = await agentSessionRepository.submitDecisions(RUN_ID, decisions, 12);

    // The page reports a failure itself.
    expect(post).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/ai/runs/${RUN_ID}/approval/`,
      { decisions, pause_sequence: 12 },
      { suppressGlobalError: true },
    );
    expect(run).toMatchObject({ id: RUN_ID, status: "queued" });
  });

  it.each([
    [409, "RUN_STATE_CONFLICT"],
    [422, "INVALID_APPROVAL_DECISION"],
  ])("keeps the server code of a refused submission (%s %s)", async (status, code) => {
    vi.spyOn(httpClient, "post").mockResolvedValue(failure(status, code));

    await expect(
      agentSessionRepository.submitDecisions(RUN_ID, [{ type: "approve" }], 12),
    ).rejects.toMatchObject({ status, envelope: { error: { code } } });
  });

  it("keeps the server code of a refused restart", async () => {
    vi.spyOn(httpClient, "post").mockResolvedValue(failure(409, "SESSION_BUSY"));

    await expect(agentSessionRepository.restart()).rejects.toMatchObject({
      status: 409,
      envelope: { error: { code: "SESSION_BUSY" } },
    });
  });
});

describe("background tasks", () => {
  const url = "/api/v1/ai/agent-session/tasks/";
  const opts = { suppressGlobalError: true };

  it("restores the task run, paginates independently and never restarts the main chat", async () => {
    const get = vi.spyOn(httpClient, "get").mockResolvedValueOnce(json(snapshot(pausedRun)))
      .mockResolvedValueOnce(json({ messages: [backendMessage(SESSION_ID, 2)] }));
    const task = taskSessionRepository(SESSION_ID);
    expect((await task.open()).activeRun).toMatchObject({ id: RUN_ID, pauseSequence: 12 });
    expect(await task.getMessagesBefore(3)).toMatchObject([{ id: SESSION_ID + ":2" }]);
    expect(get.mock.calls.map(([path]) => path)).toEqual([url + SESSION_ID + "/", url + SESSION_ID + "/messages/?before=3"]);
    await expect(task.restart()).rejects.toThrow();
  });

  it("rejects mismatched snapshots and keeps bad task links away from the main endpoint", async () => {
    const get = vi.spyOn(httpClient, "get").mockResolvedValue(json(snapshot()));
    await expect(taskSessionRepository("..").open()).rejects.toThrow();
    expect(get).toHaveBeenCalledWith(url + "invalid/", opts);
  });

  it("requests only changed results and guards inline answers with the pause sequence", async () => {
    const since = "2026-12-25T09:05:07.001002+08:00";
    const get = vi.spyOn(httpClient, "get").mockResolvedValue(json({ tasks: [] }));
    const post = vi.spyOn(httpClient, "post").mockResolvedValue(json({}));
    await activity.list(since);
    expect(get).toHaveBeenCalledWith(url + "?results_since=" + encodeURIComponent(since), opts);
    await activity.answer(RUN_ID, "第 2 題", 17);
    expect(post).toHaveBeenCalledWith("/api/v1/ai/runs/" + RUN_ID + "/answer/",
      { answer: "第 2 題", pause_sequence: 17 }, opts);
  });

  it("retries the requested task idempotently and cancels only its own run", async () => {
    const post = vi.spyOn(httpClient, "post")
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ ...pausedRun, status: "cancelled" }));
    await activity.retry(SESSION_ID, "request2");
    await activity.cancel(RUN_ID);
    expect(post.mock.calls).toEqual([
      [url + SESSION_ID + "/retry/", { request_id: "request2" }, opts],
      ["/api/v1/ai/runs/" + RUN_ID + "/cancel/", {}, opts],
    ]);
  });

  it("saves personal instructions without sending token counters", async () => {
    const change = { instructions: "用繁體中文" };
    const patch = vi.spyOn(httpClient, "patch").mockResolvedValue(json({ ...change, tokens_today: 3, token_limit: 100 }));
    expect(await activity.save(change)).toMatchObject({ ...change, tokens_today: 3 });
    expect(patch).toHaveBeenCalledWith("/api/v1/ai/agent-session/preferences/", change, opts);
  });
});
