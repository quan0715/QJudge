import { Renew, Scan } from "@popcornt/ui";
import { useEffect, useMemo, useState } from "react";
import { MobilePatrol } from "./proctor/patrol/MobilePatrol";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import ParticipantQrScanButton from "@/features/contest/components/participants/ParticipantQrScanButton";
import { useContestAdmin } from "@/features/contest/contexts";
import { isContestInExamWindow } from "@/features/contest/domain/examWindow";
import {
  getParticipantDisplayName,
  isParticipantLive,
} from "@/features/contest/domain/participantRoster";
import type { AdminPanelProps } from "@/features/contest/modules/types";
import { EventTimeline } from "../events/EventTimeline";
import { Button as KitButton, StatusIndicator, ToolbarDivider, ToolbarSearch, ToolbarSegment } from "@/shared/ui/kit";
import { SplitDashboardSkeleton } from "../ExamSkeletons";
import ContestSubmissionListScreen from "../../ContestSubmissionListScreen";
import { CONNECTION_STATUS, EXAM_STATUS, FLAGGED_STATUS } from "@/features/contest/constants/statusTones";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import { ExamHeaderActions, useOpenStudent, useRequestExamStep } from "../ExamWorkspaceSlots";
import {
  buildProctorOverview,
  filterProctorRoster,
  isProctorLiveMode,
  resolveProctorView,
  type ProctorRosterFilter,
} from "./proctor/proctorModel";
import { LiveWorkbench } from "./proctor/live/LiveWorkbench";
import { withFocus } from "./proctor/live/liveWorkbenchModel";
import { ProctorFilters, type StatusBucket } from "./proctor/ProctorFilters";
import { ProctorProgressDonut } from "./proctor/ProctorCharts";
import { ExamClock } from "../clock/ExamClock";
import styles from "./proctor/ProctorDashboard.module.scss";

const NOW_TICK_MS = 30_000;

// Still in the exam: the live dashboard shows them, so a click opens it on them.
const IN_ROOM = new Set(["in_progress", "paused", "locked"]);

function connectionKey(participant: ContestParticipant): "live" | "online" | "offline" {
  if (isParticipantLive(participant)) return "live";
  return participant.connectionStatus === "online" ? "online" : "offline";
}

export default function ProctorStep({ contestId, contest }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    participants,
    eventFeed,
    initialLoading,
    isRefreshing,
    refreshAdminData,
  } = useContestAdmin();
  const requestStep = useRequestExamStep();
  const showStudent = useOpenStudent();
  const openStudent = (id: string, order: readonly string[]) => showStudent?.(id, order);
  const { classroomId = "" } = useParams();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rosterFilter, setRosterFilter] = useState<ProctorRosterFilter>("all");
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");

  useEffect(() => {
    const intervalId = window.setInterval(() => setNowMs(Date.now()), NOW_TICK_MS);
    return () => window.clearInterval(intervalId);
  }, []);

  // Migrate legacy ?user=<id> deep links into global StudentDrawer ?student=<id>.
  const legacyUserId = searchParams.get("user");
  useEffect(() => {
    if (!legacyUserId) return;
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("user");
        next.delete("problem");
        next.set("student", legacyUserId);
        return next;
      },
      { replace: true },
    );
  }, [legacyUserId, setSearchParams]);

  const overview = useMemo(
    () => (contest ? buildProctorOverview(contest, participants, nowMs) : null),
    [contest, participants, nowMs],
  );

  const [scoreOrder, setScoreOrder] = useState<"none" | "descending" | "ascending">("none");
  const filteredRoster = useMemo(() => {
    const roster = filterProctorRoster(participants, rosterFilter, query);
    if (scoreOrder === "none") return roster;
    return [...roster].sort(({ score: a }, { score: b }) => {
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      return scoreOrder === "descending" ? b - a : a - b;
    });
  }, [participants, rosterFilter, query, scoreOrder]);

  const filteredIds = useMemo(
    () => filteredRoster.map((participant) => String(participant.userId)),
    [filteredRoster],
  );
  if (!contest || !overview) return null;

  const liveMode = isProctorLiveMode(searchParams);
  const inExamWindow = isContestInExamWindow(contest, nowMs);
  const viewMode = resolveProctorView(searchParams, contest.contestType, contest.attendancePatrol);
  const showViolations = Boolean(contest.cheatDetectionEnabled);

  const withMode = (previous: URLSearchParams) => {
    const next = new URLSearchParams(previous);
    next.delete("view");
    next.set("mode", "live");
    return next;
  };

  const enterLiveStage = () => {
    setSearchParams(withMode, { replace: false });
  };

  const watchLive = (id: string) => {
    setSearchParams((previous) => withFocus(withMode(previous), id), { replace: false });
  };

  if (liveMode && contest.cheatDetectionEnabled) {
    return (
      <LiveWorkbench
        classroomId={classroomId}
        contest={contest}
        participants={participants}
        overview={overview}
        inExamWindow={inExamWindow}
        isRefreshing={isRefreshing}
        onRefresh={refreshAdminData}
        onOpenAnswers={openStudent}
      />
    );
  }

  if (initialLoading) {
    return <SplitDashboardSkeleton variant="proctor" />;
  }

  if (viewMode === "patrol") {
    return <MobilePatrol key={contestId} contest={contest} exit={() => setSearchParams({})} />;
  }

  if (viewMode === "submissions") {
    return (
      <div className={styles.page}>
        <div className={styles.embedPanel}>
          <ContestSubmissionListScreen />
        </div>
      </div>
    );
  }

  if (viewMode === "events") {
    return (
      <div className={styles.page}>
        <div className={styles.embedPanel}>
          <EventTimeline contestId={contestId} events={eventFeed} problems={contest.problems} showStudent />
        </div>
      </div>
    );
  }

  const buckets: StatusBucket<ProctorRosterFilter>[] = [
    {
      filter: "all",
      label: t("examWorkspace.proctor.filters.all"),
      count: overview.total,
    },
    {
      filter: "in_progress",
      label: t("examWorkspace.proctor.filters.in_progress"),
      count: overview.inProgress + overview.locked,
      status: EXAM_STATUS.in_progress,
    },
    {
      filter: "submitted",
      label: t("examWorkspace.proctor.filters.submitted"),
      count: overview.submitted,
      status: EXAM_STATUS.submitted,
    },
    {
      filter: "not_started",
      label: t("examWorkspace.proctor.filters.not_started"),
      count: overview.notStarted,
      status: EXAM_STATUS.not_started,
    },
    ...(contest.attendanceCheckEnabled ? (contest.attendancePatrol ? ["confirmed", "missing"] as const : ["confirmed", "missing", "pending", "checkedOut"] as const)
      .map(filter => ({
        filter,
        label: t(`rollCall.${filter}`),
        count: filterProctorRoster(participants, filter, "").length,
      })).filter(bucket => bucket.filter !== "pending" || bucket.count || rosterFilter === "pending") : []),
    ...(showViolations
      ? [
          {
            filter: "flagged" as const,
            label: t("examWorkspace.proctor.filters.flagged"),
            count: overview.flaggedCount,
            status: FLAGGED_STATUS,
          },
        ]
      : []),
  ];

  const openRow = (id: string, status: string) => {
    if (contest.cheatDetectionEnabled && overview.phase === "running" && IN_ROOM.has(status)) watchLive(id);
    else openStudent(id, filteredIds);
  };

  // One next step for the page header while there is one: watch live while it runs, or finish preparing before it.
  const primaryAction =
    overview.phase === "running" && contest.cheatDetectionEnabled
      ? { label: t("examWorkspace.proctor.enterLiveStage"), onClick: enterLiveStage }
      : overview.phase === "upcoming"
        ? { label: t("examWorkspace.proctor.goToPrepare"), onClick: () => requestStep("publish") }
        : null;

  const confirmed = participants.filter(p => p.checkInState === "confirmed").length;
  return (
    <div className={styles.page}>
      {contest.attendancePatrol && <section className={styles.patrol}>
        <strong>{t("patrol.mode")}</strong>
        <span>{t("patrol.done")} {confirmed} / {participants.length}</span>
        <progress aria-label={t("patrol.done")} value={confirmed} max={participants.length || 1} />
        <span>{t("patrol.waiting")} {participants.length - confirmed}</span>
        <KitButton kind="secondary" onClick={() => setSearchParams({ view: "patrol" })}>{t("patrol.mode")}</KitButton>
      </section>}
      <ExamHeaderActions>
        <div className={styles.headerTools} data-flush-edge>
          <ToolbarDivider />
          <ToolbarSearch label={t("examWorkspace.proctor.searchPlaceholder")} value={query} onChange={setQuery} />
          {contest.seatingEnabled && <>
            <ToolbarDivider />
            <ToolbarSegment onClick={() => requestStep("proctor", "seating")}>{t("seating.title")}</ToolbarSegment>
          </>}
          {contest.attendanceCheckEnabled && (
            <>
              <ToolbarDivider />
              <ParticipantQrScanButton patrol={contest.attendancePatrol}
                contestId={contestId}
                participants={participants}
                onSelect={(uid) => openStudent(uid, filteredIds)}
                renderTrigger={(label, open) => (
                  <ToolbarSegment square aria-label={label} title={label} onClick={open}>
                    <Scan size={16} aria-hidden="true" />
                  </ToolbarSegment>
                )}
              />
            </>
          )}
          <ToolbarDivider />
          <ToolbarSegment square aria-label={t("adminLayout.header.refresh", "重新整理")} title={t("adminLayout.header.refresh", "重新整理")}
            disabled={isRefreshing} onClick={() => void refreshAdminData()}>
            <Renew size={16} aria-hidden="true" />
          </ToolbarSegment>
          {primaryAction && (
            <>
              <ToolbarDivider />
              <div className={styles.headerPrimary}>
                <KitButton kind="primary" onClick={primaryAction.onClick}>{primaryAction.label}</KitButton>
              </div>
            </>
          )}
        </div>
      </ExamHeaderActions>

      {/* Where the room stands: how far hand-in has got, and how long the exam has left. */}
      <div className={styles.charts}>
        <ProctorProgressDonut overview={overview} />
        <div className={styles.chartCell}>
          <ExamClock contest={contest} variant="board" />
        </div>
      </div>

      <section className={styles.panel}>

        <>
            <ProctorFilters wrap label={t("examWorkspace.proctor.rosterFilter")} buckets={buckets}
              selected={rosterFilter} onSelect={setRosterFilter} />
            {filteredRoster.length === 0 ? (
              <p className={styles.emptyState}>{t("examWorkspace.proctor.emptyRoster")}</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{t("examWorkspace.proctor.columns.student")}</th>
                      <th>{t("examWorkspace.proctor.columns.status")}</th>
                      {contest.attendanceCheckEnabled && <th>{t("rollCall.title")}</th>}
                      <th>{t("examWorkspace.proctor.columns.connection")}</th>
                      {showViolations && (
                        <th>{t("examWorkspace.proctor.columns.violations")}</th>
                      )}
                      <th aria-sort={scoreOrder}>
                        <button type="button" className={styles.scoreOrder}
                          onClick={() => setScoreOrder(scoreOrder === "descending" ? "ascending" : "descending")}>
                          {t("examWorkspace.proctor.columns.score")} <span aria-hidden="true">{scoreOrder === "none" ? "↕" : scoreOrder === "descending" ? "↓" : "↑"}</span>
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoster.map((participant) => {
                      const uid = String(participant.userId);
                      const status = participant.examStatus ?? "not_started";
                      const conn = connectionKey(participant);
                      const displayName = getParticipantDisplayName(participant);
                      const showHandle = displayName !== participant.username;
                      return (
                        <tr
                          key={uid}
                          onClick={() => openRow(uid, status)}
                        >
                          <td>
                            <button
                              type="button"
                              className={styles.studentCell}
                              onClick={(event) => {
                                event.stopPropagation();
                                openRow(uid, status);
                              }}
                            >
                              <span className={styles.studentPrimary}>{displayName}</span>
                              {showHandle && (
                                <span className={styles.studentSecondary}>
                                  @{participant.username}
                                </span>
                              )}
                            </button>
                          </td>
                          <td>
                            <StatusIndicator {...EXAM_STATUS[status]}>
                              {t(`examStatus.${status}`, status)}
                            </StatusIndicator>
                          </td>
                          {contest.attendanceCheckEnabled && <td>
                            <StatusIndicator tone={participant.checkInState === "confirmed" ? "success" : "warning"}>
                              {t(participant.checkOutState === "confirmed" ? "rollCall.out" : `rollCall.${participant.checkInState ?? "missing"}`)}
                            </StatusIndicator>
                          </td>}
                          <td>
                            <StatusIndicator {...CONNECTION_STATUS[conn]}>
                              {t(`examWorkspace.students.monitoring.${conn}`)}
                            </StatusIndicator>
                          </td>
                          {showViolations && (
                            <td>
                              <span
                                className={
                                  participant.violationCount > 0
                                    ? `${styles.numeral} ${styles.violationsAlert}`
                                    : styles.numeral
                                }
                              >
                                {participant.violationCount}
                              </span>
                            </td>
                          )}
                          <td>
                            <span className={styles.numeral}>
                              {participant.score == null ? "—" : formatScoreCompact(participant.score)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </>

      </section>
    </div>
  );
}
