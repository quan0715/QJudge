import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, TableToolbarSearch } from "@carbon/react";
import { ArrowRight, Close, Renew } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import ContestClarifications from "@/features/contest/components/ContestClarifications";
import ParticipantQrScanButton from "@/features/contest/components/participants/ParticipantQrScanButton";
import { useAdminPanelRefresh, useContestAdmin } from "@/features/contest/contexts";
import { isContestInExamWindow } from "@/features/contest/domain/examWindow";
import {
  getParticipantDisplayName,
  isParticipantLive,
} from "@/features/contest/domain/participantRoster";
import type { AdminPanelProps } from "@/features/contest/modules/types";
import { EventTimeline } from "../events/EventTimeline";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";
import { SplitDashboardSkeleton } from "../ExamSkeletons";
import { CONNECTION_STATUS, EXAM_STATUS, FLAGGED_STATUS } from "@/features/contest/constants/statusTones";
import { formatScoreCompact } from "@/features/contest/utils/scoreFormat";
import { useOpenStudent, useRequestExamStep } from "../ExamWorkspaceSlots";
import {
  buildProctorOverview,
  filterProctorRoster,
  isProctorLiveMode,
  resolveProctorView,
  type ProctorRosterFilter,
  type ProctorViewMode,
} from "./proctor/proctorModel";
import { LiveWorkbench } from "./proctor/live/LiveWorkbench";
import styles from "./proctor/ProctorDashboard.module.scss";

const NOW_TICK_MS = 30_000;

function ProctorHeroIllustration() {
  return (
    <svg viewBox="0 0 64 48" className={styles.heroArt} aria-hidden="true">
      <rect x="8" y="8" width="21" height="14" className={styles.heroPaper} />
      <rect x="35" y="8" width="21" height="14" className={styles.heroPaper} />
      <rect x="8" y="26" width="21" height="14" className={styles.heroPaper} />
      <rect x="35" y="26" width="21" height="14" className={styles.heroAccent} />
      <circle cx="15" cy="15" r="2.2" />
      <circle cx="42" cy="15" r="2.2" />
      <circle cx="15" cy="33" r="2.2" />
      <path d="M41 33 L44 36 L50 30" />
    </svg>
  );
}

type StatusBucket = {
  filter: ProctorRosterFilter;
  label: string;
  count: number;
  tone: StatusTone;
};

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
  const { registerPanelRefresh } = useAdminPanelRefresh();
  const requestStep = useRequestExamStep();
  const showStudent = useOpenStudent();
  const openStudent = (id: string, order: readonly string[]) => showStudent?.(id, order);
  const { classroomId = "" } = useParams();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rosterFilter, setRosterFilter] = useState<ProctorRosterFilter>("all");
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNowMs(Date.now()), NOW_TICK_MS);
    return () => window.clearInterval(intervalId);
  }, []);

  const refreshPanel = useCallback(async () => {
    await refreshAdminData();
  }, [refreshAdminData]);

  useEffect(
    () => registerPanelRefresh("participants", refreshPanel),
    [refreshPanel, registerPanelRefresh],
  );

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

  const filteredRoster = useMemo(
    () => filterProctorRoster(participants, rosterFilter, query),
    [participants, rosterFilter, query],
  );

  const filteredIds = useMemo(
    () => filteredRoster.map((participant) => String(participant.userId)),
    [filteredRoster],
  );
  if (!contest || !overview) return null;

  const liveMode = isProctorLiveMode(searchParams);
  const inExamWindow = isContestInExamWindow(contest, nowMs);
  const viewMode = resolveProctorView(searchParams);
  const canManageClarifications = Boolean(contest.permissions?.canManageClarifications);
  const showViolations = Boolean(contest.cheatDetectionEnabled);

  const setViewMode = (mode: ProctorViewMode) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("tab");
        if (mode === "roster") next.delete("view");
        else next.set("view", mode);
        return next;
      },
      { replace: true },
    );
  };

  const enterLiveStage = () => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set("mode", "live");
        return next;
      },
      { replace: false },
    );
  };

  const openPostAnnouncement = () => {
    setViewMode("announcements");
    setAnnouncementOpen(true);
  };

  if (liveMode) {
    return (
      <LiveWorkbench
        classroomId={classroomId}
        contest={contest}
        participants={participants}
        overview={overview}
        inExamWindow={inExamWindow}
        isRefreshing={isRefreshing}
        onRefresh={refreshPanel}
        onOpenAnswers={openStudent}
      />
    );
  }

  if (initialLoading) {
    return <SplitDashboardSkeleton variant="proctor" />;
  }

  const totalDenominator = Math.max(1, overview.total);
  const buckets: StatusBucket[] = [
    {
      filter: "in_progress",
      label: t("examWorkspace.proctor.filters.in_progress"),
      count: overview.inProgress,
      tone: EXAM_STATUS.in_progress.tone,
    },
    {
      filter: "submitted",
      label: t("examWorkspace.proctor.filters.submitted"),
      count: overview.submitted,
      tone: EXAM_STATUS.submitted.tone,
    },
    {
      filter: "locked",
      label: t("examWorkspace.proctor.filters.locked"),
      count: overview.locked,
      tone: EXAM_STATUS.locked.tone,
    },
    {
      filter: "not_started",
      label: t("examWorkspace.proctor.filters.not_started"),
      count: overview.notStarted,
      tone: EXAM_STATUS.not_started.tone,
    },
    ...(showViolations
      ? [
          {
            filter: "flagged" as const,
            label: t("examWorkspace.proctor.filters.flagged"),
            count: overview.flaggedCount,
            tone: FLAGGED_STATUS.tone,
          },
        ]
      : []),
  ];

  const heroStatus =
    overview.phase === "running"
      ? t("examWorkspace.proctor.statusRunning")
      : overview.phase === "upcoming"
        ? t("examWorkspace.proctor.statusUpcoming")
        : t("examWorkspace.proctor.statusEnded");

  const heroValue =
    overview.phase === "running"
      ? overview.inProgress
      : overview.phase === "upcoming"
        ? overview.total
        : overview.submitted;

  const heroSuffix =
    overview.phase === "running"
      ? t("examWorkspace.proctor.heroRunningSuffix", { total: overview.total })
      : overview.phase === "upcoming"
        ? t("examWorkspace.proctor.heroUpcomingSuffix")
        : t("examWorkspace.proctor.heroEndedSuffix", { total: overview.total });

  const heroCaption =
    overview.phase === "running"
      ? t("examWorkspace.proctor.heroRunningCaption", {
          online: overview.onlineCount,
          submitted: overview.submitted,
          locked: overview.locked,
        })
      : overview.phase === "upcoming"
        ? t("examWorkspace.proctor.heroUpcomingCaption")
        : t("examWorkspace.proctor.heroEndedCaption", {
            flagged: overview.flaggedCount,
            events: eventFeed.length,
          });

  const primaryAction =
    overview.phase === "running"
      ? {
          label: t("examWorkspace.proctor.enterLiveStage"),
          onClick: enterLiveStage,
        }
      : overview.phase === "upcoming"
        ? {
            label: t("examWorkspace.proctor.goToPrepare"),
            onClick: () => requestStep("publish"),
          }
        : {
            label:
              contest.contestType === "coding"
                ? t("examWorkspace.proctor.goToResults")
                : t("examWorkspace.proctor.goToGrade"),
            onClick: () =>
              requestStep(contest.contestType === "coding" ? "results" : "grade"),
          };

  const actionCols = canManageClarifications ? 2 : 1;

  return (
    <div className={styles.page}>
      <div className={styles.splitLayout}>
        <section
          className={styles.summaryCell}
          aria-label={t("examWorkspace.proctor.summaryLabel")}
        >
          <div className={styles.summaryTopRow}>
            <p className={styles.label}>{t("examWorkspace.proctor.summaryLabel")}</p>
            <span className={styles.summaryStat}>
              {t("examWorkspace.proctor.statOnline")}
              <strong
                className={styles.summaryStatValue}
                data-tone={overview.onlineCount > 0 ? "success" : undefined}
              >
                {overview.onlineCount} / {overview.total}
              </strong>
            </span>
          </div>

          {overview.total > 0 && (
            <div className={styles.statusBar} aria-hidden="true">
              {overview.inProgress > 0 && (
                <span
                  className={styles.statusSegment}
                  data-status-tone={EXAM_STATUS.in_progress.tone}
                  style={{ width: `${(overview.inProgress / overview.total) * 100}%` }}
                />
              )}
              {overview.submitted > 0 && (
                <span
                  className={styles.statusSegment}
                  data-status-tone={EXAM_STATUS.submitted.tone}
                  style={{ width: `${(overview.submitted / overview.total) * 100}%` }}
                />
              )}
              {overview.locked > 0 && (
                <span
                  className={styles.statusSegment}
                  data-status-tone={EXAM_STATUS.locked.tone}
                  style={{ width: `${(overview.locked / overview.total) * 100}%` }}
                />
              )}
              {overview.notStarted > 0 && (
                <span
                  className={styles.statusSegment}
                  data-status-tone={EXAM_STATUS.not_started.tone}
                  style={{ width: `${(overview.notStarted / overview.total) * 100}%` }}
                />
              )}
            </div>
          )}

          <div className={styles.miniBarList}>
            {buckets.map((bucket) => {
              const pct = Math.round((bucket.count / totalDenominator) * 100);
              const active = viewMode === "roster" && rosterFilter === bucket.filter;
              return (
                <button
                  key={bucket.filter}
                  type="button"
                  className={styles.miniBarRow}
                  aria-pressed={active}
                  onClick={() => {
                    setRosterFilter((current) =>
                      current === bucket.filter ? "all" : bucket.filter,
                    );
                    if (viewMode !== "roster") setViewMode("roster");
                  }}
                >
                  <span className={styles.miniBarLabel}>{bucket.label}</span>
                  <span className={styles.miniTrack}>
                    <span
                      className={styles.miniFill}
                      data-status-tone={bucket.tone}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                  <span className={styles.miniRatio}>
                    {bucket.count} ({pct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section
          className={styles.hero}
          data-entry="proctor"
          aria-label={t("examWorkspace.proctor.heroLabel")}
        >
          <div className={styles.heroBody}>
            <div className={styles.heroTop}>
              <p className={styles.heroLabel}>
                <span className={styles.heroStatus}>{heroStatus}</span>
              </p>
              <ProctorHeroIllustration />
            </div>

            <div>
              <p className={styles.heroFigure}>
                <span>{heroValue}</span>
                <span className={styles.heroSuffix}>{heroSuffix}</span>
              </p>
              <p className={styles.heroCaption}>{heroCaption}</p>
            </div>
          </div>

          <div className={styles.actionList} data-cols={actionCols}>
            {canManageClarifications && (
              <button
                type="button"
                className={styles.actionRow}
                onClick={openPostAnnouncement}
              >
                <span className={styles.actionTitle}>
                  {t("examWorkspace.proctor.postAnnouncement")}
                </span>
                <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className={styles.actionRow}
              data-emphasis="primary"
              onClick={primaryAction.onClick}
            >
              <span className={styles.actionTitle}>{primaryAction.label}</span>
              <ArrowRight size={16} className={styles.actionArrow} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      <section className={styles.panel}>
        <header className={styles.panelHead}>
          <div className={styles.modes} role="group" aria-label={t("examWorkspace.proctor.view")}>
            <button
              type="button"
              aria-pressed={viewMode === "roster"}
              onClick={() => setViewMode("roster")}
            >
              {`${t("examWorkspace.proctor.views.roster")} (${filteredRoster.length})`}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "events"}
              onClick={() => setViewMode("events")}
            >
              {t("examWorkspace.proctor.views.events")}
              {eventFeed.length > 0 ? ` (${eventFeed.length})` : ""}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "announcements"}
              onClick={() => setViewMode("announcements")}
            >
              {t("examWorkspace.proctor.views.announcements")}
            </button>
          </div>
        </header>

        {viewMode === "roster" && (
          <>
            <div className={styles.rosterToolbar}>
              <div className={styles.searchWrap}>
                <TableToolbarSearch
                  labelText={t("examWorkspace.proctor.roster")}
                  placeholder={t("examWorkspace.proctor.searchPlaceholder")}
                  size="sm"
                  value={query}
                  persistent
                  onChange={(event) => {
                    if (event && typeof event !== "string" && "target" in event) {
                      setQuery(event.target.value);
                    }
                  }}
                />
              </div>

              {rosterFilter !== "all" && (
                <button
                  type="button"
                  className={styles.activeFilterPill}
                  onClick={() => setRosterFilter("all")}
                >
                  <span>{t(`examWorkspace.proctor.filters.${rosterFilter}`)}</span>
                  <Close size={14} aria-hidden="true" />
                </button>
              )}

              <div className={styles.toolbarEnd}>
                {contest.attendanceCheckEnabled && (
                  <ParticipantQrScanButton
                    contestId={contestId}
                    participants={participants}
                    onSelect={(uid) => openStudent(uid, filteredIds)}
                  />
                )}
                <Button
                  kind="ghost"
                  size="sm"
                  hasIconOnly
                  renderIcon={Renew}
                  iconDescription={t("adminLayout.header.refresh", "重新整理")}
                  tooltipPosition="bottom"
                  disabled={isRefreshing}
                  onClick={() => void refreshPanel()}
                />
              </div>
            </div>

            {filteredRoster.length === 0 ? (
              <p className={styles.emptyState}>{t("examWorkspace.proctor.emptyRoster")}</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{t("examWorkspace.proctor.columns.student")}</th>
                      <th>{t("examWorkspace.proctor.columns.status")}</th>
                      <th>{t("examWorkspace.proctor.columns.connection")}</th>
                      {showViolations && (
                        <th>{t("examWorkspace.proctor.columns.violations")}</th>
                      )}
                      <th>{t("examWorkspace.proctor.columns.score")}</th>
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
                          onClick={() => openStudent(uid, filteredIds)}
                        >
                          <td>
                            <button
                              type="button"
                              className={styles.studentCell}
                              onClick={(event) => {
                                event.stopPropagation();
                                openStudent(uid, filteredIds);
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
                              {formatScoreCompact(participant.score ?? 0)}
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
        )}

        {viewMode === "events" && (
          <div className={styles.embedPanel}>
            <EventTimeline contestId={contestId} events={eventFeed} showStudent />
          </div>
        )}

        {viewMode === "announcements" && (
          <div className={styles.embedPanel}>
            <ContestClarifications
              contestId={contestId}
              mode="manage"
              problems={contest.problems}
              contestStatus={contest.status}
              contestEndTime={contest.endTime}
              embedded
              compact
              announcementOpen={announcementOpen}
              onAnnouncementOpenChange={setAnnouncementOpen}
            />
          </div>
        )}
      </section>
    </div>
  );
}
