import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckmarkFilled, WarningFilled } from "@carbon/icons-react";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveState, LiveTarget } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { SignalArt, type SignalKind } from "./SignalArt";
import styles from "./LiveWorkbench.module.scss";

type Props = {
  participant: ContestParticipant;
  target?: LiveTarget;
  transport: LiveTransport | null;
  state: LiveState;
  /** tile: a cell of the grid; stage: the big window of the single view; thumb: the strip under it. */
  variant: "tile" | "stage" | "thumb";
  /** The student is on the stage: their thumbnail is marked and draws no video, since a stream binds to one element. */
  selected?: boolean;
  onOpen?: (userId: string) => void;
};

/** One student's screen as a small rounded window, with their webcam tucked in the corner. */
export function LiveWindow({ participant, target, transport, state, variant, selected = false, onOpen }: Props) {
  const { t } = useTranslation("contest");
  const name = participant.displayName || participant.username;
  const identity = target?.sources.includes("screen_share") ? target.identity : undefined;
  const showVideo = Boolean(identity) && !selected;
  const showWebcam = showVideo && variant !== "thumb" && Boolean(target?.sources.includes("webcam"));
  const [playing, setPlaying] = useState<string | null>(null);
  const connected = state === "connected" && playing === identity && Boolean(identity);
  // What to draw when there is no picture: never shared, on its way, or dropped.
  const signal: SignalKind | null = state === "reconnecting" || state === "unavailable"
    || (!identity && participant.connectionStatus === "offline") ? "lost"
    : !identity ? "noScreen"
      : !connected && !selected ? "connecting" : null;
  const signalLabel = signal === "lost" ? t("examWorkspace.proctor.live.signalLost")
    : signal === "noScreen" ? t("proctoringPanel.noScreen", "尚無螢幕分享") : t("action.loading", "連線中...");

  const bindScreen = useCallback((element: HTMLVideoElement | null) => {
    if (identity) transport?.bindTargetVideo(identity, "screen_share", element);
  }, [identity, transport]);
  const bindWebcam = useCallback((element: HTMLVideoElement | null) => {
    if (identity) transport?.bindTargetVideo(identity, "webcam", element);
  }, [identity, transport]);

  const body: ReactNode = <>
    <span className={styles.media}>
      {showVideo ? (
        <video ref={bindScreen} autoPlay playsInline muted onPlaying={() => setPlaying(identity ?? null)}
          onPause={() => setPlaying(null)} onEnded={() => setPlaying(null)} onEmptied={() => setPlaying(null)}
          onWaiting={() => setPlaying(null)} />
      ) : null}
      {signal && <SignalArt kind={signal} label={signalLabel} />}
    </span>
    {showWebcam && (
      <span className={styles.webcam}>
        <video ref={bindWebcam} autoPlay playsInline muted aria-label={t("proctoringPanel.sourceWebcam", "Webcam")} />
      </span>
    )}
    {participant.violationCount > 0 && (
      <span className={styles.attention}>
        <WarningFilled size={16} aria-hidden="true" />
        {variant === "thumb" ? participant.violationCount
          : t("proctoringPanel.violationCount", "違規 {{count}} 次", { count: participant.violationCount })}
      </span>
    )}
    {connected && variant !== "thumb" && (
      <span className={styles.connected} role="img" aria-label={t("liveView.connected", "已連線")}>
        <CheckmarkFilled size={16} />
      </span>
    )}
    {variant !== "stage" && <span className={styles.windowName} title={name}>{name}</span>}
  </>;

  return onOpen ? (
    <button type="button" className={styles.window} data-variant={variant} aria-pressed={selected}
      aria-label={t("examWorkspace.proctor.live.open", { name })} onClick={() => onOpen(String(participant.userId))}>
      {body}
    </button>
  ) : (
    <div className={styles.window} data-variant={variant}>{body}</div>
  );
}
