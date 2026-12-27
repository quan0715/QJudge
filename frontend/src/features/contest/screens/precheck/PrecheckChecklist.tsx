import { useState, useEffect, useRef, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { FitToScreen, Laptop, Screen, Video, User, MediaPreview, CheckItem as CheckRow } from "@popcornt/ui";
import { peekPrecheckScreenShareHandoff } from "../../anticheat/screenShareHandoffStore";
import { peekPrecheckWebcamHandoff } from "../../anticheat/webcamHandoffStore";
import { isStreamLive } from "../../anticheat/mediaStreamHealth";
import { type CheckItem, checkLabels } from "./precheckEnvironment";
import styles from "./ExamPrecheck.module.scss";

// The handoff owns the tracks. A preview must never consume or stop them.
export function CapturePreview({ source, label }: { source: "screen" | "webcam"; label: string }) {
  return <StreamPreview key={source} source={source} label={label} />;
}

function StreamPreview({ source, label }: { source: "screen" | "webcam"; label: string }) {
  const [stream, setStream] = useState(() => {
    const capture = source === "screen" ? peekPrecheckScreenShareHandoff() : peekPrecheckWebcamHandoff();
    return capture && isStreamLive(capture) ? capture : null;
  });
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const player = video.current;
    if (!player || !stream) return;
    player.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    const ended = () => setStream(null);
    track.addEventListener("ended", ended);
    return () => {
      track.removeEventListener("ended", ended);
      player.srcObject = null;
    };
  }, [stream]);

  return stream ? (
    <MediaPreview state="ready" className={styles.preview}>
      <video ref={video} aria-label={label} autoPlay muted playsInline />
    </MediaPreview>
  ) : null;
}

const checkIcons: Record<string, typeof Laptop> = {
  device: Laptop, shareScreen: Screen,
  webcam: Video, fullscreen: FitToScreen, eligibility: User,
};

export function PrecheckActionIcon({ id }: { id: string }) {
  const Icon = checkIcons[id];
  return Icon ? <Icon aria-hidden="true" /> : null;
}

export function PrecheckChecklist({ items, activeId, activeRow }: {
  items: CheckItem[];
  activeId?: string;
  activeRow?: Ref<HTMLDivElement>;
}) {
  const { t } = useTranslation(["contest", "common"]);
  const labelsByStatus = checkLabels(t);
  const checkStates = { pending: "pending", running: "checking", pass: "success", fail: "error", blocked: "error" } as const;
  const requirementKeys: Record<string, string> = { shareScreen: "sharing", webcam: "webcam" };
  return (
    <div className={styles.checkList}>
      {items.map((item) => {
        const Icon = checkIcons[item.id] ?? User;
        const hint = requirementKeys[item.id];
        const detail = item.status === "pass"
          ? item.id === "webcam" ? item.detail : undefined
          : item.detail || (hint && t(`precheck.environment.requirements.${hint}`));
        return (
          <CheckRow
            key={item.id}
            className={styles.checkItem}
            ref={item.id === activeId ? activeRow : undefined}
            leading={<Icon size={24} />}
            current={item.id === activeId}
            label={item.label}
            state={checkStates[item.status]}
            message={labelsByStatus[item.status]}
          >
            {detail && <p className={styles.checkDetail}>{detail}</p>}
            {item.status === "pass" && item.id === "shareScreen" && (
              <CapturePreview source="screen" label={t("precheck.environment.checks.sharing")} />
            )}
            {item.status === "pass" && item.id === "webcam" && (
              <CapturePreview source="webcam" label={item.label} />
            )}
          </CheckRow>
        );
      })}
    </div>
  );
}
