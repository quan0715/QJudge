import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAttendancePhotos } from "./useAttendancePhotos";
import { useAttendanceFrame } from "./useAttendanceFrame";
import { useQrScanner } from "./useQrScanner";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function captureSession() {
  let count = 0;
  const create = vi.fn(() => "blob:" + ++count);
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const tr = (_key: string, label: string) => label;
  const hook = renderHook(() => useAttendancePhotos({ tr, photoPolicy: "room_and_selfie" }), {
    wrapper: StrictMode,
  });
  return { ...hook, create, revoke };
}

describe("attendance photo ownership", () => {
  it("keeps the room photo when retaking the selfie, and releases each preview once", () => {
    const { result, create, revoke, unmount } = captureSession();
    const room = new Blob(["room"]);
    act(() => result.current.applyCapture(room));
    expect(result.current.nextPhoto?.id).toBe("selfie");
    act(() => result.current.acceptPhoto());
    expect(result.current.currentPhoto.id).toBe("selfie");
    act(() => result.current.applyCapture(new Blob(["selfie"])));
    expect(result.current.allPhotosCaptured).toBe(true);
    act(() => result.current.acceptPhoto());
    act(() => result.current.retakePhoto());
    expect(result.current.photoBlobs).toEqual({ room });
    expect(result.current.completedPhotoCount).toBe(1);
    expect(result.current.allPhotosCaptured).toBe(false);
    expect(revoke.mock.calls).toEqual([["blob:2"]]);
    act(() => result.current.applyCapture(new Blob(["replacement"])));
    expect(result.current.reviewPhotoUrl).toBe("blob:3");
    expect(create).toHaveBeenCalledTimes(3);
    unmount();
    expect(revoke.mock.calls.flat().sort()).toEqual(["blob:1", "blob:2", "blob:3"]);
  });

  it("does not leak or double-release a preview when capture and reset are batched", () => {
    const { result, create, revoke, unmount } = captureSession();
    act(() => {
      result.current.applyCapture(new Blob(["first"]));
      result.current.applyCapture(new Blob(["second"]));
      result.current.reset();
    });
    expect(result.current.photoUrls).toEqual({});
    expect(result.current.photoBlobs).toEqual({});
    expect(result.current.currentPhoto.id).toBe("room");
    unmount();
    expect(create).toHaveBeenCalledTimes(2);
    expect(revoke.mock.calls).toEqual([["blob:1"], ["blob:2"]]);
  });
});

it("serializes slow native scans, retries detector failures and ignores late results", async () => {
  vi.useFakeTimers();
  let finish!: (codes: { rawValue: string }[]) => void;
  const detect = vi.fn().mockRejectedValueOnce(new Error("camera busy"))
    .mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("BarcodeDetector", class { detect = detect; });
  const onDetected = vi.fn();
  const videoRef = { current: document.createElement("video") };
  Object.defineProperty(videoRef.current, "readyState", { value: 2 });
  const { unmount } = renderHook(() => useQrScanner({ active: true, videoRef, onDetected }));
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  expect(detect).toHaveBeenCalledTimes(2);
  unmount();
  await act(async () => { finish([{ rawValue: "late" }]); });
  expect(onDetected).not.toHaveBeenCalled();
});

it("drops late frames after rescan or unmount and revokes a frozen preview once", async () => {
  const create = vi.fn(() => "blob:scan");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const frames: BlobCallback[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(cb => { frames.push(cb); });
  const video = document.createElement("video");
  const { result, unmount } = renderHook(useAttendanceFrame, { wrapper: StrictMode });
  const accept = vi.fn();
  act(() => {
    void result.current.freezeFrame(video);
    result.current.clearFrame();
    void result.current.freezeFrame(video);
  });
  await act(async () => { frames[1](new Blob()); frames[0](new Blob()); });
  expect(result.current.frozenScanUrl).toBe("blob:scan");
  expect(create).toHaveBeenCalledTimes(1);
  act(() => {
    void result.current.capture(video, accept);
    result.current.clearFrame();
    void result.current.freezeFrame(video);
  });
  unmount();
  await act(async () => { frames[2](new Blob()); frames[3](new Blob()); });
  expect(create).toHaveBeenCalledTimes(1);
  expect(accept).not.toHaveBeenCalled();
  expect(revoke.mock.calls).toEqual([["blob:scan"]]);
});
