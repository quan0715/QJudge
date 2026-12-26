import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

import { useAnticheatWebcamCapture } from "./useAnticheatWebcamCapture";

let handoff: MediaStream | null = null;

vi.mock("@/shared/state/examCaptureSessionStore", () => ({
  getExamCaptureSessionId: () => "capture-session",
  setExamCaptureSessionId: vi.fn(),
}));
vi.mock("@/features/contest/anticheat/webcamHandoffStore", () => ({
  consumePrecheckWebcamHandoff: () => handoff,
  consumeRuntimeWebcamHandoff: () => null,
  setRuntimeWebcamHandoff: vi.fn(),
  clearPrecheckWebcamHandoff: vi.fn(),
  clearRuntimeWebcamHandoff: vi.fn(),
}));
vi.mock("@/features/contest/anticheat/mediaApi", () => ({
  requestUserMediaVideo: vi.fn(),
  supportsUserMediaApi: () => true,
}));

describe("useAnticheatWebcamCapture", () => {
  it("keeps the precheck handoff during hydration and releases it when monitoring stops", async () => {
    const track = { readyState: "live", muted: false, stop: vi.fn(), addEventListener: vi.fn() };
    handoff = { active: true, getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    const { result, rerender } = renderHook(
      monitorStream => useAnticheatWebcamCapture({ contestId: "contest-a", enabled: true, monitorStream }),
      { initialProps: false },
    );
    expect(track.stop).not.toHaveBeenCalled();
    rerender(true);
    await waitFor(() => expect(result.current.streamActive).toBe(true));
    rerender(false);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(result.current.stream).toBeNull();
    expect(result.current.streamActive).toBe(false);
  });

  it("exposes the policy-owned live webcam stream", async () => {
    const track = { readyState: "live", muted: false, stop: vi.fn(), addEventListener: vi.fn() };
    handoff = { active: true, getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    const { result } = renderHook(() => useAnticheatWebcamCapture({
      contestId: "contest-a", enabled: true, monitorStream: true,
    }));

    await waitFor(() => expect(result.current.stream).toBe(handoff));
  });
});
