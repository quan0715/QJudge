import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCameraStream } from "./useCameraStream";

function media() {
  const getUserMedia = vi.fn<MediaDevices["getUserMedia"]>();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { getUserMedia, stop, stream };
}

afterEach(() => vi.unstubAllGlobals());

const options = { active: true, facingMode: "environment" } as const;

it("stops a late permission grant without attaching it after manual stop", async () => {
  const { getUserMedia, stop, stream } = media();
  let grant!: (value: MediaStream) => void;
  getUserMedia.mockImplementation(() => new Promise(resolve => { grant = resolve; }));
  const { result, unmount } = renderHook(() => useCameraStream(options));
  act(() => result.current.stopStream());
  await act(async () => { grant(stream); });
  expect(result.current.streamRef.current).toBeNull();
  unmount();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("does not retry or surface a superseded camera error", async () => {
  const { getUserMedia, stop, stream } = media();
  let deny!: () => void;
  getUserMedia.mockImplementationOnce(() => new Promise((_, reject) => {
    deny = () => reject(new Error("old failure"));
  })).mockResolvedValue(stream);
  const { result, rerender, unmount } = renderHook(
    (facingMode: VideoFacingModeEnum) => useCameraStream({ active: true, facingMode }),
    { initialProps: "environment" as VideoFacingModeEnum },
  );
  rerender("user");
  await waitFor(() => expect(result.current.cameraState).toBe("ready"));
  await act(async () => { deny(); });
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  expect(result.current.cameraError).toBeNull();
  expect(result.current.streamRef.current).toBe(stream);
  expect(stop).not.toHaveBeenCalled();
  unmount();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("retries unsupported constraints but stops prompting on permission denial", async () => {
  const { getUserMedia } = media();
  getUserMedia.mockRejectedValueOnce(new DOMException("", "OverconstrainedError"))
    .mockRejectedValue(new DOMException("", "NotAllowedError"));
  const { result, unmount } = renderHook(() => useCameraStream(options));
  await waitFor(() => expect(result.current.cameraState).toBe("unavailable"));
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  unmount();
});

it("detaches the current video and releases each track once", async () => {
  const { getUserMedia, stop, stream } = media();
  getUserMedia.mockResolvedValue(stream);
  const { result, unmount } = renderHook(() => useCameraStream(options));
  await waitFor(() => expect(result.current.cameraState).toBe("ready"));
  const video = document.createElement("video");
  video.play = vi.fn().mockResolvedValue(undefined);
  act(() => result.current.setVideoElement(video));
  expect(video.srcObject).toBe(stream);
  act(() => result.current.stopStream());
  expect(video.srcObject).toBeNull();
  unmount();
  expect(stop).toHaveBeenCalledTimes(1);
});
