import "fake-indexeddb/auto";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { IntegrityUploadProvider } from "./IntegrityUploadProvider";
import { useIntegrityUploadOwner } from "./IntegrityUploadContext";
import { IndexedDbIntegrityOutbox } from "@/infrastructure/browser/integrity/indexedDbIntegrityOutbox";
import { OpfsEvidenceStore } from "@/infrastructure/browser/integrity/opfsEvidenceStore";
import { getDeviceId } from "@/infrastructure/api/http.client";
import { endExam } from "@/infrastructure/api/repositories/exam.repository";
import type { ExamRuntimeState } from "@/core/entities/contest.entity";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("shows a persistent warning when event storage cannot initialize without removing the answer", async () => {
  vi.mocked(localStorage.getItem).mockReturnValue("device-a");
  vi.spyOn(IndexedDbIntegrityOutbox, "open").mockRejectedValue(new Error("IndexedDB unavailable"));
  const runId = crypto.randomUUID();
  const run = { id: runId, participantId: 44, sessionState: "active", health: "healthy",
    registrySnapshot: { version: "v1", definitions: {} }, policySnapshot: {} };
  const state: ExamRuntimeState = { server_now: new Date().toISOString(), serverOffsetMs: 0,
    start_time: null, end_time: null, schedule_revision: 1, participant_id: 44, exam_status: "in_progress",
    integrity_run: { id: runId, session_state: "active", schedule_revision: 1, health: "healthy", accept_until: null },
    session_identity: { active_device_matches: true, device_id: getDeviceId(), attempt_id: crypto.randomUUID(), next_sequence: 1 },
    integrity_upload: null };
  function Answer() {
    const configure = useIntegrityUploadOwner()?.configure;
    useLayoutEffect(() => { configure?.({ enabled: true, contestId: "1", integrityRun: run,
      snapshotProvider: () => ({ pageVisible: true, online: true, fullscreen: false,
        screenCapture: "disabled", webcamCapture: "disabled", activeSourceDescriptors: [] }) });
    }, [configure]);
    return <input aria-label="answer" defaultValue="do not lose this answer" />;
  }
  const { unmount } = render(<IntegrityUploadProvider contestId="1" runtimeState={state}><Answer /></IntegrityUploadProvider>);
  try {
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("監考事件記錄無法啟動"));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("do not lose this answer");
  } finally { unmount(); }
});

it.each(["storage", "network"])("keeps answer DOM/outbox through submit and completion despite a %s failure", async (failure) => {
  vi.mocked(localStorage.getItem).mockReturnValue("device-a");
  const runId = crypto.randomUUID();
  const run = { id: runId, participantId: 44, sessionState: "active", health: "unhealthy",
    registrySnapshot: { version: "v1", definitions: {} }, policySnapshot: {}, webcamRequired: false };
  const open = vi.spyOn(IndexedDbIntegrityOutbox, "open");
  const append = vi.spyOn(IndexedDbIntegrityOutbox.prototype, "append");
  let currentOwner: ReturnType<typeof useIntegrityUploadOwner>;
  const mediaOpen = vi.spyOn(OpfsEvidenceStore, "open");
  if (failure === "storage") mediaOpen.mockRejectedValue(new Error("local media unavailable"));
  else mediaOpen.mockResolvedValue({ reconcile: async () => {}, listDescriptors: async () => [],
    pendingDescriptorSummaries: async () => [], markReported: async () => {}, close: async () => {} } as unknown as OpfsEvidenceStore);
  const requests: Record<string, unknown>[] = [];
  let uploadComplete = false;
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    requests.push(JSON.parse(init.body));
    if (failure === "network" && requests.length === 1) return new Response("unavailable", { status: 503 });
    return new Response(JSON.stringify({ acked_through_seq: 100, processed_through_seq: 100,
      pending_commands: [], release_evidence_before_ms: 0, upload_status: uploadComplete ? "complete" : "pending" }), { status: 200 });
  }));
  let state: ExamRuntimeState = { server_now: new Date().toISOString(), serverOffsetMs: 0,
    start_time: null, end_time: new Date(Date.now() + 60000).toISOString(), schedule_revision: 1,
    participant_id: 44, exam_status: "in_progress", integrity_run: { id: runId,
      session_state: "active", schedule_revision: 1, health: "unhealthy", accept_until: null },
    session_identity: { active_device_matches: true, device_id: getDeviceId(), attempt_id: crypto.randomUUID(), next_sequence: 1 }, integrity_upload: null };
  const Answer = () => {
    const owner = useIntegrityUploadOwner();
    useLayoutEffect(() => { currentOwner = owner; });
    const configure = owner?.configure;
    const emitter = owner?.emitter;
    useLayoutEffect(() => { configure?.({ enabled: true, contestId: "1", integrityRun: run,
      snapshotProvider: () => ({ pageVisible: true, online: true, fullscreen: false,
        screenCapture: "disabled", webcamCapture: "disabled", activeSourceDescriptors: [] }) });
      void emitter?.emit({ eventType: "exam_entered", clientOccurredAtMs: 1000, payload: {} });
      return () => configure?.(null);
    }, [configure, emitter]);
    return <input aria-label="answer" defaultValue="saved answer" />;
  };
  const tree = (answer: boolean) => <IntegrityUploadProvider contestId="1" runtimeState={state}>{answer ? <Answer /> : <p>Submitted</p>}</IntegrityUploadProvider>;
  const { rerender, unmount } = render(tree(true));
  const input = screen.getByRole("textbox");
  await waitFor(() => expect(requests.length).toBeGreaterThan(0));
  expect(JSON.stringify(requests)).toContain("exam_entered");
  state = { ...state, schedule_revision: 2, end_time: new Date(Date.now() + 120000).toISOString() };
  rerender(tree(true));
  expect(screen.getByRole("textbox")).toBe(input);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ exam_status: "submitted" }), { status: 200 }));
  await act(async () => { await endExam("1"); });
  const count = append.mock.calls.length;
  await currentOwner!.emitter.emit({ eventType: "focus_lost", clientOccurredAtMs: 1000, payload: {} });
  expect(append).toHaveBeenCalledTimes(count);
  state = { ...state, exam_status: "submitted", session_identity: { ...state.session_identity, active_device_matches: false },
    integrity_upload: { upload_status: "pending", accept_until: new Date(Date.now() + 60000).toISOString(), final_seq: null,
      received_seq: 0, processed_seq: 0, commands_drained: false } };
  await act(async () => { rerender(tree(false)); });
  await waitFor(async () => {
    await currentOwner!.flush();
    expect(requests.some((body) => body.final_seq !== undefined)).toBe(true);
  }, { timeout: 5000 });
  expect(open).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Submitted")).toBeTruthy();
  uploadComplete = true;
  await act(async () => { await currentOwner!.flush(); });
  state = { ...state, integrity_upload: { ...state.integrity_upload!, upload_status: "complete" } };
  await act(async () => { rerender(tree(false)); });
  // Upload state is never shown to the student, whatever failed.
  expect(screen.queryByRole("status")).toBeNull();
  // A reset mounts the answer child before the provider's passive effect has
  // replaced the completed owner. The first entry must belong to the NEW scope.
  const nextAttempt = crypto.randomUUID();
  uploadComplete = false;
  state = { ...state, exam_status: "in_progress", integrity_upload: null,
    session_identity: { ...state.session_identity, active_device_matches: true, attempt_id: nextAttempt, next_sequence: 1 } };
  await act(async () => { rerender(tree(true)); });
  await waitFor(async () => {
    await currentOwner!.flush();
    expect(requests.some((body) => {
      const scope = body.upload_scope as { attempt_id?: string } | undefined;
      const observations = body.observations as { records?: Array<{ event_type: string }> } | undefined;
      return scope?.attempt_id === nextAttempt && observations?.records?.some((record) => record.event_type === "exam_entered");
    })).toBe(true);
  }, { timeout: 5000 });
  unmount();
});

const leavingIsBlocked = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

it("stops guarding page exit once there is nothing left for this device to send", async () => {
  const runId = crypto.randomUUID();
  const base: ExamRuntimeState = { server_now: new Date().toISOString(), serverOffsetMs: 0,
    start_time: null, end_time: null, schedule_revision: 1, participant_id: 44, exam_status: "in_progress",
    integrity_run: { id: runId, session_state: "active", schedule_revision: 1, health: "healthy", accept_until: null },
    session_identity: { active_device_matches: false, device_id: null, attempt_id: null, next_sequence: null },
    integrity_upload: null };
  const view = (state: ExamRuntimeState) => <IntegrityUploadProvider contestId="1" runtimeState={state}><p>page</p></IntegrityUploadProvider>;
  const { rerender, unmount } = render(view(base));
  expect(leavingIsBlocked()).toBe(true);

  // Submitted, but this device holds no upload grant (another device, or none issued).
  await act(async () => { rerender(view({ ...base, exam_status: "submitted" })); });
  expect(leavingIsBlocked()).toBe(false);

  const pending = { upload_status: "pending" as const, final_seq: null, received_seq: 0, processed_seq: 0, commands_drained: false };
  await act(async () => { rerender(view({ ...base, exam_status: "submitted",
    integrity_upload: { ...pending, accept_until: new Date(Date.now() + 60000).toISOString() } })); });
  expect(leavingIsBlocked()).toBe(true);

  await act(async () => { rerender(view({ ...base, exam_status: "submitted",
    integrity_upload: { ...pending, accept_until: new Date(Date.now() - 1000).toISOString() } })); });
  expect(leavingIsBlocked()).toBe(false);
  unmount();
});
