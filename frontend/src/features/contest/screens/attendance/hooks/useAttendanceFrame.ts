import { useCallback, useEffect, useRef, useState } from "react";

async function captureFrameToBlob(video: HTMLVideoElement): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("camera_capture_unavailable");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("photo_capture_failed"));
    }, "image/webp", 0.9);
  });
}

export function useAttendanceFrame() {
  const version = useRef(0);
  const preview = useRef("");
  const [frozenScanUrl, setFrozenScanUrl] = useState("");

  const release = useCallback(() => {
    version.current++;
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = "";
  }, []);
  useEffect(() => release, [release]);

  const clearFrame = useCallback(() => {
    release();
    setFrozenScanUrl("");
  }, [release]);

  // QR previews and attendance photos share the camera. Only the latest capture can finish.
  const capture = useCallback(async (video: HTMLVideoElement, accept: (blob: Blob) => void) => {
    const current = ++version.current;
    try {
      const blob = await captureFrameToBlob(video);
      if (current === version.current) accept(blob);
    } catch (error) {
      if (current === version.current) throw error;
    }
  }, []);

  const freezeFrame = useCallback(async (video: HTMLVideoElement) => {
    clearFrame();
    try {
      await capture(video, (blob) => {
        preview.current = URL.createObjectURL(blob);
        setFrozenScanUrl(preview.current);
      });
    } catch {
      // A missing preview must not block credential verification.
    }
  }, [capture, clearFrame]);

  return { frozenScanUrl, clearFrame, freezeFrame, capture };
}
