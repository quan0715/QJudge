import {
  ChartColumn,
  DataTable,
  Download,
  Edit,
  ListChecked,
  Screen,
  TaskApproved,
  TaskEdit,
  View,
  WarningAlt,
  type CarbonIconType,
} from "@carbon/icons-react";
import type { TFunction } from "i18next";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import { examStepPath, type ExamStep } from "../../domain/examLifecycle";
import { countAttempts, entryStep, type EntryKey } from "./steps/overview/overviewModel";

/**
 * Each phase's icon, open or collapsed, so a phase keeps its place and shape across the toggle.
 * Every sidebar icon is 16px like the tools: Carbon's 2-unit strokes land on whole pixels at 16,
 * while 20 scales them to blurry 1.25px lines.
 */
export const PHASE_ICONS: Record<EntryKey, CarbonIconType> = {
  prepare: TaskEdit,
  proctor: View,
  results: ChartColumn,
};

export type UrgentSignal = {
  text: string;
  tone: "focus" | "warning";
};

export type SidebarQuickAction = {
  label: string;
  icon: CarbonIconType;
  onClick: () => void;
};

export type PhaseSubViewItem = {
  key: string;
  label: string;
  href: string;
  icon: CarbonIconType;
  active: boolean;
};

type BuildSidebarContextInput = {
  classroomId: string;
  contest: ContestDetail;
  participants: Pick<ContestParticipant, "examStatus">[];
  grading: { graded: number; pending: number } | null;
  appeals: number;
  now: number;
  selected: EntryKey;
  view: string;
  requestStep: (step: ExamStep) => void;
  goTo: (path: string) => void;
  onExport: () => void;
  t: TFunction<"contest">;
};

export function buildUrgentSignals({
  contest,
  participants,
  grading,
  appeals,
  now,
  t,
}: Pick<BuildSidebarContextInput, "contest" | "participants" | "grading" | "appeals" | "now" | "t">): Partial<Record<EntryKey, UrgentSignal>> {
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);
  const started = now >= startMs;
  const ended = now >= endMs;
  const isPaper = contest.contestType === "paper_exam";
  const attempts = countAttempts(participants);
  // The overall active count also includes locked and paused attempts.
  const interrupted = participants.some(p => p.examStatus === "locked" || p.examStatus === "paused");

  return {
    proctor:
      started && !ended && attempts.active > 0
        ? { text: t(interrupted ? "examWorkspace.overview.inExam" : "examWorkspace.overview.answering", { count: attempts.active }), tone: "focus" }
        : undefined,
    results:
      appeals > 0
        ? { text: t("examWorkspace.overview.appealCount", { count: appeals }), tone: "warning" }
        : isPaper && ended && grading?.pending
          ? { text: t("examWorkspace.overview.pendingGrading", { count: grading.pending }), tone: "warning" }
          : undefined,
  };
}

export function buildSidebarQuickAction({
  classroomId,
  contest,
  grading,
  appeals,
  now,
  selected,
  view,
  requestStep,
  goTo,
  onExport,
  t,
}: Omit<BuildSidebarContextInput, "participants">): SidebarQuickAction {
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);
  const started = now >= startMs;
  const ended = now >= endMs;
  const isPaper = contest.contestType === "paper_exam";

  if (contest.status === "draft" || !started) {
    if (selected === "prepare" && view === "compose") {
      return {
        label: t("examWorkspace.sidebar.quickAction.publish", "發布設定"),
        icon: TaskEdit,
        onClick: () => requestStep("publish"),
      };
    }
    return {
      label: t("examWorkspace.sidebar.quickAction.compose", "編輯題目"),
      icon: Edit,
      onClick: () => requestStep("compose"),
    };
  }

  if (!ended) {
    const proctorPath = examStepPath(classroomId, contest.id, "proctor");
    if (!contest.cheatDetectionEnabled) {
      return contest.seatingEnabled && view !== "seating"
        ? { label: t("seating.title"), icon: DataTable, onClick: () => goTo(proctorPath + "?view=seating") }
        : { label: t("examWorkspace.sidebar.events"), icon: WarningAlt, onClick: () => goTo(proctorPath + "?view=events") };
    }
    if (selected === "proctor" && view === "live") {
      return {
        label: t("examWorkspace.sidebar.quickAction.events", "檢視異常事件"),
        icon: WarningAlt,
        onClick: () => goTo(`${proctorPath}?view=events`),
      };
    }
    return {
      label: t("examWorkspace.sidebar.quickAction.liveProctor", "進入即時監考"),
      icon: Screen,
      onClick: () => goTo(`${proctorPath}?mode=live`),
    };
  }

  const resultsPath = examStepPath(classroomId, contest.id, "results");
  if (appeals > 0) {
    // Only paper exams take appeals, and they are answered in the workbench.
    if (selected === "results" && view === "work") {
      return {
        label: t("examWorkspace.sidebar.quickAction.viewResults", "查看成績報表"),
        icon: ChartColumn,
        onClick: () => goTo(resultsPath),
      };
    }
    return {
      label: t("examWorkspace.sidebar.quickAction.handleAppeals", "處理申訴 ({{count}})", { count: appeals }),
      icon: TaskApproved,
      onClick: () => goTo(`${resultsPath}?mode=work`),
    };
  }

  if (isPaper && grading?.pending && grading.pending > 0) {
    if (selected === "results" && view === "work") {
      return {
        label: t("examWorkspace.sidebar.quickAction.gradeOverview", "批改總覽"),
        icon: TaskApproved,
        onClick: () => goTo(`${resultsPath}?view=questions`),
      };
    }
    return {
      label: t("examWorkspace.sidebar.quickAction.continueGrading", "繼續批改 ({{count}})", { count: grading.pending }),
      icon: ListChecked,
      onClick: () => goTo(`${resultsPath}?mode=work`),
    };
  }

  if (contest.automaticResults && selected === "results" && view === "submissions") {
    return {
      label: t("examWorkspace.sidebar.quickAction.viewResults", "查看成績報表"),
      icon: ChartColumn,
      onClick: () => goTo(resultsPath),
    };
  }

  if (!contest.automaticResults && !contest.resultsPublished) {
    return {
      label: t("examWorkspace.sidebar.quickAction.publishResults", "檢視並公布成績"),
      icon: ChartColumn,
      onClick: () => goTo(resultsPath),
    };
  }

  if (selected === "results") {
    return {
      label: t("examWorkspace.sidebar.quickAction.exportScores", "匯出檔案"),
      icon: Download,
      onClick: onExport,
    };
  }

  return {
    label: t("examWorkspace.sidebar.quickAction.viewResults", "查看成績報表"),
    icon: ChartColumn,
    onClick: () => requestStep("results"),
  };
}

export function buildPhaseViews({
  classroomId,
  contest,
  now,
  selected,
  view,
  t,
}: Pick<BuildSidebarContextInput, "classroomId" | "contest" | "now" | "selected" | "view" | "t">): (key: EntryKey) => PhaseSubViewItem[] {
  const isPaper = contest.contestType === "paper_exam";
  const ended = now >= Date.parse(contest.endTime);
  // A coding exam's submissions are one view: under proctoring while they come in, under results after.
  const submissions = { key: "submissions", label: t("examWorkspace.sidebar.submissions"), icon: ListChecked };
  type SubView = { key: string; label: string; query?: string; step?: ExamStep; icon: CarbonIconType };
  const phaseViews: Partial<Record<EntryKey, SubView[]>> = {
    prepare: [
      ...(contest.seatingEnabled ? [{ key: "seating", label: t("seating.title"), query: "?view=seating", icon: DataTable }] : []),
      { key: "compose", label: t("examWorkspace.sidebar.compose"), step: "compose", icon: Edit },
    ],
    proctor: [
      ...(contest.seatingEnabled ? [{ key: "seating", label: t("seating.title"), query: "?view=seating", icon: DataTable }] : []),
      ...(!contest.cheatDetectionEnabled ? [] : [{ key: "live", label: t("examWorkspace.sidebar.liveProctor"), query: "?mode=live", icon: Screen }]),
      { key: "events", label: t("examWorkspace.sidebar.events"), query: "?view=events", icon: WarningAlt },
      ...(!isPaper && !contest.individualDurationMinutes ? [{
        key: "standings", label: t("workspace.standings.title"), query: "?view=standings", icon: DataTable,
      }] : []),
      ...(!isPaper && !ended ? [{ ...submissions, query: "?view=submissions" }] : []),
    ],
    // Results lay every score out in one table, the coding leaderboard included; grading happens here too.
    results: [
      { key: "table", label: t("examWorkspace.sidebar.resultsTable"), query: "?mode=table", icon: DataTable },
      ...(isPaper ? [{ key: "work", label: t("examWorkspace.sidebar.gradeWorkbench"), query: "?mode=work", icon: TaskApproved }] : []),
      ...(!isPaper && ended ? [{ ...submissions, query: "?mode=submissions" }] : []),
    ],
  };

  return (key: EntryKey) => {
    const own = phaseViews[key];
    if (!own) return [];
    const overviewPath = examStepPath(classroomId, contest.id, entryStep(key, contest.status));
    return own.map((item) => ({
      key: item.key,
      label: item.label,
      icon: item.icon,
      active: key === selected && view === item.key,
      href: item.step ? examStepPath(classroomId, contest.id, item.step) : overviewPath + (item.query ?? ""),
    }));
  };
}
