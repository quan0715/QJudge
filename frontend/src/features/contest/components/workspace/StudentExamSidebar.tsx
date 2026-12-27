import { ExamTimeRing, ExamAction } from "./ExamControls";
import { candidateEnd } from "../../domain/individualTiming";
import type { ReactNode } from "react";
import { useNowMs } from "../../hooks/useNowMs";
import { useTranslation } from "react-i18next";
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

interface Props {
  contest: ContestDetail;
  preview: boolean;
  onSolveRoute: boolean;
  onPrimary: (action: StudentPrimaryAction) => void;
  /** Phone drawer only: the rail's panels as rows above the account. */
  tools?: ReactNode;
  /** In the phone drawer, which has no right rail, the sidebar also carries the account menu. */
  inDrawer?: boolean;
}

/**
 * widget: the bottom-left ring when folded; sidebar: the expanded countdown and progress bar;
 * bar: one line in the phone top bar; overview: the time beside the exam schedule.
 */
type ClockProps = Pick<Props, "contest" | "preview"> & { variant?: "widget" | "sidebar" | "bar" | "overview" };

/** The last stretch is where a student needs the nudge. */
const URGENT_MS = 5 * 60_000;

/** Time left, in the form the variant has room for. */
export function ExamClock({ contest, preview, variant = "widget" }: ClockProps) {
  const { t } = useTranslation("contest");
  const { runtime } = useContest();
  const { timeLeft, isCountdownToStart } = useContestTimers({
    contest,
    contestId: contest.id,
    enableMainCountdown: !(preview && contest.individualDurationMinutes && !contest.deadlineAt),
    refreshContest: preview ? undefined : runtime.refresh,
  });
  const now = useNowMs() + (contest.serverTimeOffsetMs ?? 0);
  const minutes = contest.individualDurationMinutes;
  if (preview && minutes && !contest.deadlineAt) {
    return variant === "widget" ? null : <span>{t("individual.timeLimit", "限時 {{minutes}} 分鐘", { minutes })}</span>;
  }
  const end = candidateEnd(contest);
  const endMs = Date.parse(end);
  const startMs = minutes ? endMs - minutes * 60000 : Date.parse(contest.startTime);
  const ended = contest.examStatus === "submitted" || endMs <= now;
  const deadline = end
    ? new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : null;
  const value = ended
    ? t("workspace.schedule.ended", "已結束")
    : isCountdownToStart && variant !== "overview"
      ? t("answering.runtimeNav.startsIn", "{{time}} 後開始", { time: timeLeft })
      : timeLeft;
  // The overview schedule already gives the exact start and end times.
  if (variant === "overview") return <time>{value}</time>;
  const remaining = ended ? 0 : Math.max(0, endMs - now);
  // What is left of the exam's whole length, 1 at the start and 0 at the deadline; before the start it is full.
  const left = ended ? 0 : isCountdownToStart || !(endMs > startMs) ? 1 : Math.min(1, remaining / (endMs - startMs));
  const urgent = !ended && !isCountdownToStart && remaining <= URGENT_MS;
  const label = t("studentWorkspace.page.timeLeft", "剩餘時間");
  const monitoring = !preview && contest.examStatus === "in_progress" && variant === "bar";
  if (variant === "widget") {
    const hover = [label + " " + value, deadline && t("studentWorkspace.deadline", "{{time}} 截止", { time: deadline })].filter(Boolean).join(" · ");
    return (
      <div className={styles.clock} data-exam-tour="clock" data-variant="widget">
        <ExamTimeRing hover={hover} label={label + " " + value} running={!ended && !isCountdownToStart} urgent={urgent} left={left} />
      </div>
    );
  }
  return (
    <div className={styles.clock} data-exam-tour="clock" data-variant={variant}>
      <time className={styles.clockValue} data-state={ended ? "ended" : isCountdownToStart ? "before" : "running"}>
        {value}
      </time>
      {variant === "sidebar" && !isCountdownToStart && !ended && deadline && (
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

type ActionProps = Pick<Props, "contest" | "preview" | "onSolveRoute" | "onPrimary"> & { variant?: "sidebar" | "bar" | "rail" };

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
  return <ExamAction variant={variant} label={label} handIn={action.kind === "handIn"}
    disabled={action.kind === "handIn" && (!handIn.available || handIn.submitting)}
    onClick={() => {
      if (drawer.open) drawer.close();
      if (action.kind === "handIn") handIn.open();
      else onPrimary(action);
    }} />;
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
  const { collapsed } = useAppShellSidebar();
  const drawer = useAppShellDrawer();
  const navigator = useContestRuntimeNavigator();
  const { contest, preview, onSolveRoute } = props;
  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined}>
      {props.inDrawer && !collapsed && (
        <div className={styles.cover}>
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
      {!props.inDrawer && (
        <div className={styles.examFooter}>
          <ExamClock contest={contest} preview={preview} variant={collapsed ? "widget" : "sidebar"} />
        </div>
      )}
      {props.tools && <div className={styles.tools}>{props.tools}</div>}
      {props.inDrawer && <StudentIdentityMenu contest={contest} compact={collapsed} />}
    </div>
  );
}
