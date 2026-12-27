import { useCallback, useEffect, useRef, useState } from "react";

export type CameraState = "requesting" | "ready" | "unavailable";

type Options = {
  active: boolean;
  retry?: number;
  facingMode: VideoFacingModeEnum;
  messages?: {
    unsupported?: string;
    unavailable?: string;
  };
};

export type UseCameraStreamResult = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  setVideoElement: (node: HTMLVideoElement | null) => void;
  streamRef: React.MutableRefObject<MediaStream | null>;
  cameraState: CameraState;
  cameraError: string | null;
  stopStream: () => void;
};

function attachStreamToVideo(video: HTMLVideoElement, stream: MediaStream) {
  if (video.srcObject !== stream) {
    if (video.srcObject) video.srcObject = null;
    video.srcObject = stream;
  }
  video.muted = true;
  video.playsInline = true;
  void video.play().catch(() => undefined);
}

async function requestCameraStream(facingMode: VideoFacingModeEnum, signal: AbortSignal): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { exact: facingMode } }, audio: false },
    { video: { facingMode: { ideal: facingMode } }, audio: false },
    { video: true, audio: false },
  ];
  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === "NotAllowedError")) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("camera_unavailable");
}

function stopMediaStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function useCameraStream({ active, facingMode, messages, retry }: Options): UseCameraStreamResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<CameraState>("requesting");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const pending = useRef<AbortController | null>(null);
  const stopStream = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    const stream = streamRef.current;
    streamRef.current = null;
    if (!stream) return;
    const video = videoRef.current;
    if (video?.srcObject === stream) video.srcObject = null;
    stopMediaStream(stream);
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;

    const start = async () => {
      setCameraState("requesting");
      setCameraError(null);
      if (typeof navigator.mediaDevices?.getUserMedia !== "function") {
        setCameraState("unavailable");
        setCameraError(messages?.unsupported ?? "此瀏覽器不支援相機存取，請改由教師協助簽到。");
        return;
      }
      try {
        const stream = await requestCameraStream(facingMode, signal);
        // getUserMedia cannot be aborted. Release a late grant without touching a new stream.
        if (signal.aborted) {
          stopMediaStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) attachStreamToVideo(videoRef.current, stream);
        setCameraState("ready");
      } catch {
        if (signal.aborted) return;
        stopStream();
        setCameraState("unavailable");
        setCameraError(messages?.unavailable ?? "camera_unavailable");
      }
    };

    void start();
    return stopStream;
  }, [active, facingMode, messages?.unavailable, messages?.unsupported, retry, stopStream]);

  const setVideoElement = useCallback((node: HTMLVideoElement | null) => {
    const previous = videoRef.current;
    if (previous && previous !== node && previous.srcObject === streamRef.current) previous.srcObject = null;
    videoRef.current = node;
    if (node && streamRef.current) attachStreamToVideo(node, streamRef.current);
  }, []);

  return { videoRef, setVideoElement, streamRef, cameraState, cameraError, stopStream };
}
