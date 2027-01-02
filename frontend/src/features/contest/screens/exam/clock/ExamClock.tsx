import { useInterval } from "@/shared/hooks/useInterval";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { formatDateTime } from "@/i18n/dateUtils";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import { formatExamDuration, formatExamTime } from "../../../utils/examWorkspaceFormat";
import { examClockState, formatClockTime, formatCountdown, type ExamClockState } from "./clockModel";
import styles from "./ExamClock.module.scss";

type Props = {
  contest: Pick<ContestDetail, "status" | "startTime" | "endTime">;
  /** line: the sidebar's state line; rail: the collapsed sidebar's ring; board: the proctor overview's big clock. */
  variant: "line" | "rail" | "board";
};

const TONE: Record<ExamClockState["kind"], StatusTone> = {
  draft: "neutral",
  scheduled: "neutral",
  countdown: "neutral",
  running: "accent",
  ended: "success",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_FORMAT = { month: "long", day: "numeric", weekday: "short" } as const;
const RING = 28;
const RING_R = 11;
const RING_C = 2 * Math.PI * RING_R;

/** The exam's clock: a countdown just before it opens, the time left (and how far along) while it runs, then its plain state. */
export function ExamClock({ contest, variant }: Props) {
  const { t } = useTranslation("contest");
  const [now, setNow] = useState(Date.now);
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);
  const state = examClockState(contest.status, startMs, endMs, now);
  const ticking = state.kind === "countdown" || state.kind === "running";

  useInterval(() => setNow(Date.now()), ticking ? 1000 : null);

  // The proctor board keeps the final time window. The navigation no longer needs a timer.
  if (state.kind === "ended" && variant !== "board") return null;

  const time = (ms: number) =>
    ms > DAY_MS ? formatExamDuration(Math.ceil(ms / 60_000), t) : formatCountdown(ms);
  const line =
    state.kind === "draft" ? t("examWorkspace.overview.draft")
    : state.kind === "scheduled" ? t("examWorkspace.sidebar.startsAt", { time: formatExamTime(contest.startTime) })
    : state.kind === "countdown" ? t("examWorkspace.sidebar.startsIn", { time: time(state.remainingMs) })
    : state.kind === "running" ? t("examWorkspace.sidebar.remaining", { time: time(state.remainingMs) })
    : t("examWorkspace.overview.ended");
  const percent = state.kind === "running" ? Math.min(100, Math.round(state.elapsed * 100)) : 0;
  const bar = state.kind === "running" && (
    <div className={styles.track} role="progressbar" aria-label={t("examWorkspace.sidebar.examProgress")}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span className={styles.fill} style={{ width: `${state.elapsed * 100}%` }} />
    </div>
  );

  if (variant === "rail") {
    return (
      <span className={styles.rail} role="img" aria-label={line} title={line} data-kind={state.kind}>
        <svg viewBox={`0 0 ${RING} ${RING}`} aria-hidden="true">
          <circle cx={RING / 2} cy={RING / 2} r={RING_R} className={styles.ringTrack} />
          {state.kind === "running" && (
            <circle cx={RING / 2} cy={RING / 2} r={RING_R} className={styles.ringArc}
              strokeDasharray={`${state.elapsed * RING_C} ${RING_C}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
          )}
          <circle cx={RING / 2} cy={RING / 2} r={3} className={styles.ringDot} data-status-tone={TONE[state.kind]} />
        </svg>
      </span>
    );
  }

  if (variant === "board") {
    const label =
      state.kind === "running" ? t("examWorkspace.proctor.clockRemaining")
      : state.kind === "countdown" || state.kind === "scheduled" ? t("examWorkspace.proctor.clockStartsIn")
      : state.kind === "ended" ? t("examWorkspace.proctor.clockEnded")
      : t("examWorkspace.overview.draft");
    // Before and during the exam the big figure counts down; afterwards it is how long the exam ran.
    const value =
      state.kind === "running" || state.kind === "countdown" ? time(state.remainingMs)
      : state.kind === "scheduled" ? formatExamTime(contest.startTime)
      : state.kind === "ended" ? formatExamDuration(Math.round((endMs - startMs) / 60_000), t)
      : null;
    const sameDay = new Date(startMs).toDateString() === new Date(endMs).toDateString();
    return (
      <div className={styles.board} data-kind={state.kind}>
        <span className={styles.boardLabel}>{label}</span>
        {value && <span className={styles.boardValue}>{value}</span>}
        {state.kind !== "draft" && (
          <div className={styles.boardWindow}>
            {bar || <div className={styles.track} aria-hidden="true">{state.kind === "ended" && <span className={styles.fillDone} />}</div>}
            <div className={styles.boardEnds}>
              <span>{sameDay ? formatClockTime(startMs) : formatExamTime(contest.startTime)}</span>
              {sameDay && <span className={styles.boardDate}>{formatDateTime(startMs, DAY_FORMAT)}</span>}
              <span>{sameDay ? formatClockTime(endMs) : formatExamTime(contest.endTime)}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.line} data-kind={state.kind}>
      <span className={styles.lineText}>
        <StatusIndicator tone={TONE[state.kind]}>{line}</StatusIndicator>
      </span>
      {bar}
    </div>
  );
}
