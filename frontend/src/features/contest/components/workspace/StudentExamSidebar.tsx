import { candidateEnd } from "../../domain/individualTiming";
import { useId, useState, type ReactNode } from "react";
import { useInterval } from "@/shared/hooks/useInterval";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight } from "@carbon/icons-react";
import { useAppShellSidebar, useAppShellDrawer } from "@/shared/ui/kit";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { isContestParticipant } from "../../domain/contestRuntimePolicy";
import { useContestTimers } from "../../hooks/useContestTimers";
import { useContest } from "../../contexts/ContestContext";
import { useContestRuntimeNavigator } from "../../contexts/useContestRuntimeNavigator";
import { resolveStudentPrimaryAction, type StudentPrimaryAction } from "../studentDashboard/studentDashboardState";
import { ExamMonitoringIndicator } from "./ExamMonitoringIndicator";
import { StudentIdentityMenu } from "./StudentIdentityMenu";
import { StudentQuestionList } from "./StudentQuestionList";
import { useExamHandIn } from "./ExamHandIn";
import styles from "./StudentExamSidebar.module.scss";

/** The current time, ticking once a second, so rendering itself never reads the clock. */
function useNowMs() {
  const [now, setNow] = useState(() => Date.now());
  useInterval(() => setNow(Date.now()), 1000);
  return now;
}

interface Props {
  contest: ContestDetail;
  preview: boolean;
  onSolveRoute: boolean;
  canLeave: boolean;
  onLeave: () => void;
  onPrimary: (action: StudentPrimaryAction) => void;
  /** Phone drawer only: the rail's panels as rows above the account. */
  tools?: ReactNode;
  /** In the phone drawer, which has no right rail, the sidebar also carries the account menu. */
  inDrawer?: boolean;
}

/**
 * widget: a ring at the top of the right rail; sidebar: text and a progress bar under the exam's title;
 * bar: one line in the phone top bar; overview: the exam page's large figure.
 */
type ClockProps = Pick<Props, "contest" | "preview"> & { variant?: "widget" | "sidebar" | "bar" | "overview" };

/** The last stretch is where a student needs the nudge. */
const URGENT_MS = 5 * 60_000;

/** The bulbs' inner height in the hourglass's 24-unit box: the top one runs y 4–11, the bottom one y 13–20. */
const BULB = 7;

/**
 * An hourglass for the rail: the sand left sits in the top bulb and the sand gone in the bottom one, so it
 * empties as the exam runs out. A thin stream falls through the neck, slowly, while time is running.
 */
function Hourglass({ left, running, urgent }: { left: number; running: boolean; urgent: boolean }) {
  const id = useId();
  return (
    <svg className={styles.hourglass} width={20} height={20} viewBox="0 0 24 24" aria-hidden="true"
      data-left={Math.round(left * 100)} data-running={running || undefined} data-urgent={urgent || undefined}>
      <defs>
        <clipPath id={id + "top"}><rect x="0" width="24" y={11 - BULB * left} height={BULB * left} /></clipPath>
        <clipPath id={id + "bottom"}><rect x="0" width="24" y={20 - BULB * (1 - left)} height={BULB * (1 - left)} /></clipPath>
      </defs>
      <path className={styles.sand} clipPath={"url(#" + id + "top)"} d="M8 4h8v2c0 2.2-2.2 4-4 5-1.8-1-4-2.8-4-5z" />
      <path className={styles.sand} clipPath={"url(#" + id + "bottom)"} d="M8 20h8v-2c0-2.2-2.2-4-4-5-1.8 1-4 2.8-4 5z" />
      {running && left > 0 && <line className={styles.stream} x1="12" x2="12" y1="11.5" y2="19" />}
      <path className={styles.glass} d="M6 3h12M6 21h12M7 3v3c0 3 3 5 5 6-2 1-5 3-5 6v3M17 3v3c0 3-3 5-5 6 2 1 5 3 5 6v3" />
    </svg>
  );
}

/** Time left, in the form the variant has room for. */
export function ExamClock({ contest, preview, variant = "widget" }: ClockProps) {
  const { t } = useTranslation("contest");
  const { runtime } = useContest();
  const { timeLeft, isCountdownToStart } = useContestTimers({
    contest,
    contestId: contest.id,
    enableMainCountdown: !(preview && contest.individualDurationMinutes),
    refreshContest: preview ? undefined : runtime.refresh,
  });
  const now = useNowMs() + (contest.serverTimeOffsetMs ?? 0);
  const minutes = contest.individualDurationMinutes;
  if (preview && minutes) {
    return variant === "widget" ? null : <span>{t("individual.trialLimit", "正式考試限時 {{minutes}} 分鐘", { minutes })}</span>;
  }
  const end = candidateEnd(contest);
  const endMs = Date.parse(end);
  const startMs = minutes ? endMs - minutes * 60000 : Date.parse(contest.startTime);
  const ended = contest.examStatus === "submitted" || endMs <= now;
  const deadline = end
    ? new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : null;
  // The overview's status line already says the exam has not started, so its large figure is the time alone.
  const value = ended
    ? t("workspace.schedule.ended", "已結束")
    : isCountdownToStart && variant !== "overview"
      ? t("answering.runtimeNav.startsIn", "{{time}} 後開始", { time: timeLeft })
      : timeLeft;
  const start = contest.startTime
    ? new Date(contest.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : null;
  const remaining = ended ? 0 : Math.max(0, endMs - now);
  // What is left of the exam's whole length, 1 at the start and 0 at the deadline; before the start it is full.
  const left = ended ? 0 : isCountdownToStart || !(endMs > startMs) ? 1 : Math.min(1, remaining / (endMs - startMs));
  const urgent = !ended && !isCountdownToStart && remaining <= URGENT_MS;
  const label = t("studentWorkspace.page.timeLeft", "剩餘時間");
  const monitoring = !preview && contest.examStatus === "in_progress" && variant !== "sidebar";
  if (variant === "widget") {
    const running = !ended && !isCountdownToStart;
    const hover = [label + " " + value, deadline && t("studentWorkspace.deadline", "{{time}} 截止", { time: deadline })].filter(Boolean).join(" · ");
    return (
      <div className={styles.clock} data-exam-tour="clock" data-variant="widget" role="timer" aria-label={label + " " + value} title={hover}>
        <div className={styles.hourglassCell}>
          <Hourglass left={left} running={running} urgent={urgent} />
        </div>
        {monitoring && <ExamMonitoringIndicator contest={contest} />}
      </div>
    );
  }
  return (
    <div className={styles.clock} data-exam-tour={variant === "bar" ? undefined : variant === "sidebar" ? undefined : "clock"} data-variant={variant}>
      <time className={styles.clockValue} data-state={ended ? "ended" : isCountdownToStart ? "before" : "running"}>
        {value}
      </time>
      {variant === "overview" && !ended && isCountdownToStart && start && (
        <span className={styles.clockDeadline}>{t("studentWorkspace.startsAt", "{{time}} 開考", { time: start })}</span>
      )}
      {(variant === "overview" || variant === "sidebar") && !isCountdownToStart && !ended && deadline && (
        <span className={styles.clockDeadline}>{t("studentWorkspace.deadline", "{{time}} 截止", { time: deadline })}</span>
      )}
      {variant === "sidebar" && (
        <div className={styles.clockBar} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(left * 100)} data-urgent={urgent || undefined}>
          <span style={{ width: left * 100 + "%" }} />
        </div>
      )}
      {monitoring && <ExamMonitoringIndicator contest={contest} />}
    </div>
  );
}

type ActionProps = Pick<Props, "contest" | "preview" | "onSolveRoute" | "onPrimary"> & { variant?: "sidebar" | "bar" };

const ENTRY = { start: "start", resume: "resume", answer: "backToAnswering", restart: "rejoin" } as const;

export function StudentExamAction({ contest, preview, onSolveRoute, onPrimary, variant = "sidebar" }: ActionProps) {
  const { t } = useTranslation("contest");
  const handIn = useExamHandIn();
  const drawer = useAppShellDrawer();
  const nowMs = useNowMs() + (contest.serverTimeOffsetMs ?? 0);
  const action = preview && onSolveRoute
    ? ({ kind: "handIn" } as const)
    : resolveStudentPrimaryAction(contest, {
        participant: isContestParticipant(contest),
        nowMs,
        onSolveRoute,
      });
  if (action.kind === "none") return null;
  const label =
    action.kind === "handIn" ? t("studentWorkspace.handIn.title", "交卷")
    : action.kind === "attendance"
      ? t("studentDashboard.attendance." + (action.purpose === "check_in" ? "checkIn" : "checkOut"))
      : t("studentDashboard.actions." + ENTRY[action.kind]);
  return (
    <button
      type="button"
      className={variant === "bar" ? styles.barAction : styles.action}
      data-exam-tour={action.kind === "handIn" && variant === "sidebar" ? "hand-in" : undefined}
      disabled={action.kind === "handIn" && (!handIn.available || handIn.submitting)}
      onClick={() => {
        if (drawer.open) drawer.close();
        if (action.kind === "handIn") handIn.open();
        else onPrimary(action);
      }}
    >
      <span>{label}</span>
      {variant === "sidebar" && <ArrowRight size={16} aria-hidden="true" />}
    </button>
  );
}

export function StudentExamTool({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.toolRow} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function StudentExamSidebar(props: Props) {
  const { t } = useTranslation("contest");
  const { collapsed } = useAppShellSidebar();
  const drawer = useAppShellDrawer();
  const navigator = useContestRuntimeNavigator();
  const { contest, preview, canLeave, onLeave, onSolveRoute } = props;
  const backLabel = preview ? t("studentWorkspace.backSettings", "返回考試設定") : t("studentWorkspace.back", "返回課程");
  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined}>
      {collapsed ? (
        canLeave && (
          <div className={styles.collapsedHead}>
            <button type="button" className={styles.backIcon} aria-label={backLabel} title={backLabel} onClick={onLeave}>
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          </div>
        )
      ) : (
        <div className={styles.cover}>
          {canLeave && (
            <button type="button" className={styles.backLink} onClick={onLeave}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>{backLabel}</span>
            </button>
          )}
          <h2 className={styles.title}>{contest.name}</h2>
          <ExamClock contest={contest} preview={preview} variant="sidebar" />
          <StudentExamAction {...props} />
        </div>
      )}
      {onSolveRoute && navigator && (
        <StudentQuestionList
          collapsed={collapsed}
          navigator={{
            ...navigator,
            onSelect: (index) => {
              navigator.onSelect(index);
              if (drawer.open) drawer.close();
            },
          }}
        />
      )}
      {props.tools && <div className={styles.tools}>{props.tools}</div>}
      {props.inDrawer && <StudentIdentityMenu contest={contest} compact={collapsed} />}
    </div>
  );
}
