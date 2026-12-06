import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const getTargets = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/api/repositories/liveMonitoring.repository", () => ({ getLiveMonitoringTargets: getTargets }));

import { useLiveSubscription, useLiveTargets } from "./useLiveTargets";

const fresh: LiveTargetSnapshot = { observedAt: "t", stale: false, targets: [{ userId: "a", identity: "id-a", sources: ["screen_share"] }] };

beforeEach(() => { vi.useFakeTimers(); getTargets.mockResolvedValue(fresh); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it("polls every ten seconds while enabled", async () => {
  renderHook(() => useLiveTargets({ contestId: "e", enabled: true, refreshKey: 0 }));
  await act(async () => {});
  expect(getTargets).toHaveBeenCalledTimes(1);
  await act(async () => { vi.advanceTimersByTime(10_000); });
  expect(getTargets).toHaveBeenCalledTimes(2);
});

it("does not ask for targets outside the exam window", async () => {
  renderHook(() => useLiveTargets({ contestId: "e", enabled: false, refreshKey: 0 }));
  await act(async () => { vi.advanceTimersByTime(30_000); });
  expect(getTargets).not.toHaveBeenCalled();
});

it("keeps the last targets when a reply is stale", async () => {
  const { result } = renderHook(() => useLiveTargets({ contestId: "e", enabled: true, refreshKey: 0 }));
  await act(async () => {});
  getTargets.mockResolvedValue({ observedAt: null, stale: true, targets: [] });
  await act(async () => { vi.advanceTimersByTime(10_000); });
  expect(result.current.snapshot.stale).toBe(true);
  expect(result.current.snapshot.targets).toEqual(fresh.targets);
});

it("subscribes only the given students who share a screen", () => {
  const transport = { selectTargets: vi.fn() } as unknown as LiveTransport;
  const snapshot: LiveTargetSnapshot = { observedAt: null, stale: false, targets: [
    { userId: "a", identity: "id-a", sources: ["screen_share", "webcam"] },
    { userId: "b", identity: "id-b", sources: ["webcam"] },
  ] };
  renderHook(() => useLiveSubscription(transport, snapshot, ["a", "b"]));
  expect(transport.selectTargets).toHaveBeenLastCalledWith([{ identity: "id-a", sources: ["screen_share", "webcam"] }]);
});

it("receives only the screen of thumbnails and everything of the focused student", () => {
  const transport = { selectTargets: vi.fn() } as unknown as LiveTransport;
  const snapshot: LiveTargetSnapshot = { observedAt: null, stale: false, targets: [
    { userId: "a", identity: "id-a", sources: ["screen_share", "webcam"] },
    { userId: "b", identity: "id-b", sources: ["screen_share", "webcam"] },
  ] };
  renderHook(() => useLiveSubscription(transport, snapshot, ["a", "b"], ["a"]));
  expect(transport.selectTargets).toHaveBeenLastCalledWith([
    { identity: "id-a", sources: ["screen_share", "webcam"] },
    { identity: "id-b", sources: ["screen_share"] },
  ]);
});
