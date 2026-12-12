import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { IconButton } from "@carbon/react";
import {
  Locked,
  OpenPanelLeft,
  Renew,
  View,
  WarningAltFilled,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { Classroom } from "@/core/entities/classroom.entity";
import {
  createClassroom,
  getClassrooms,
} from "@/infrastructure/api/repositories/classroom.repository";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { sortClassroomsByRole } from "@/features/classroom/domain/classroomLanding";
import { CreateClassroomModal } from "@/features/classroom/components/CreateClassroomModal";
import { usePageHeaderActionsSlot } from "@/features/app/contexts/PageHeaderActionsContext";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import { UserMenu } from "@/features/app/components/UserMenu";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { ClassroomSwitcher } from "@/features/app/components/workspace/ClassroomSwitcher";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { candidateEnd } from "@/features/contest/domain/individualTiming";
import { useContestTimers } from "@/features/contest/hooks/useContestTimers";
import { ExamModeMonitorModal } from "@/features/contest/components/modals/ExamModeMonitorModal";
import { useExamMonitoringStatus } from "@/features/contest/contexts/ExamMonitoringStatusContext";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { TimeDisplay } from "@/shared/ui/dashboard";
import { useToast } from "@/shared/contexts/ToastContext";
import styles from "./WorkspaceTopNav.module.scss";
import refreshStyles from "@/shared/ui/RefreshAnimation.module.scss";

interface WorkspaceTopNavProps {
  showSidebarControl: boolean;
}

export function WorkspaceTopNav({ showSidebarControl }: WorkspaceTopNavProps) {
  const { t } = useTranslation("common");
  const { t: tClassroom } = useTranslation("classroom");
  const { user } = useAuth();
  const { showToast } = useToast();
  const { left } = useWorkspace();
  const pageHeaderActions = usePageHeaderActionsSlot();
  const navigate = useNavigate();
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const userId = user?.id;
  const canCreate = user?.role === "teacher" || user?.role === "admin";
  const userLabel = user ? user.profile?.display_name?.trim() || user.username : "";

  useEffect(() => {
    let active = true;
    if (userId === undefined) return;
    void getClassrooms("mine").then((rows) => {
      if (!active) return;
      setClassrooms(sortClassroomsByRole(rows));
    }).catch(() => {
      if (active) setClassrooms([]);
    });
    return () => {
      active = false;
    };
  }, [userId, listVersion]);

  const goToClassroom = useCallback((targetId: string) => {
    navigate(`/classrooms/${targetId}`);
  }, [navigate]);

  const handleCreateClassroom = useCallback(async (name: string, description: string) => {
    const created = await createClassroom({ name, description });
    setCreateOpen(false);
    showToast({ kind: "success", title: tClassroom("landing.createSuccess", "教室建立成功") });
    setListVersion((v) => v + 1);
    navigate(`/classrooms/${created.id}`);
  }, [navigate, showToast, tClassroom]);

  return (
    <header className={styles.root}>
      <div className={styles.left}>
        {showSidebarControl ? (
          <IconButton
            kind="ghost"
            size="lg"
            align="bottom"
            label={t("workspaceTopNav.expandSidebar", "展開側欄")}
            onClick={left.open}
            className={styles.sidebarButton}
          >
            <OpenPanelLeft size={20} />
          </IconButton>
        ) : null}

        <BrandLockup className={styles.brand} />

        <nav
          className={styles.context}
          aria-label={t("workspaceTopNav.contextLabel", "Workspace context")}
        >
          <ClassroomSwitcher
            label={userLabel}
            classrooms={classrooms}
            canCreate={canCreate}
            onSwitch={goToClassroom}
            onCreate={() => setCreateOpen(true)}
          />
        </nav>
      </div>

      <div className={styles.actions}>
        {pageHeaderActions}
        <AiAssistantNavButton />
        <UserMenu />
      </div>
      {/* Mounted only while open, so the empty landing's own form is never doubled. */}
      {canCreate && createOpen ? (
        <CreateClassroomModal
          open
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreateClassroom}
        />
      ) : null}
    </header>
  );
}

/** `showRefresh` is off when the page supplies its own, more complete refresh action. */
export function RuntimeNavExtras({ showRefresh = true }: { showRefresh?: boolean } = {}) {
  const { t } = useTranslation("contest");
  const [monitoringOpen, setMonitoringOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const queryClient = useQueryClient();
  const { contest, runtime } = useContest();
  const monitoringReminder = useExamMonitoringStatus();
  const awaitingStart = !!contest?.individualDurationMinutes && !contest.deadlineAt && !contest.startedAt;
  const { timeLeft, isCountdownToStart } = useContestTimers({
    contest,
    contestId: contest?.id,
    refreshContest: runtime.refresh,
  });

  const handleRefresh = async () => {
    if (!contest || refreshing) return;
    setRefreshing(true);
    try {
      await Promise.allSettled([
        runtime.refresh(),
        queryClient.invalidateQueries({ queryKey: ["contestSubmissions", contest.id] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  if (!contest) return null;

  const monitoringLabel = monitoringReminder
    ? t(`exam.monitoringReminder.${monitoringReminder.source}`, {
        defaultValue: t("exam.monitoringIssueHint", "監控需處理"),
      })
    : contest.examStatus === "locked"
      ? t("exam.locked", "已鎖定")
      : contest.examStatus === "paused"
        ? t("exam.paused", "已暫停")
        : t("exam.monitoring", "監控中");
  const MonitoringIcon = monitoringReminder || contest.examStatus === "paused"
    ? WarningAltFilled
    : contest.examStatus === "locked"
      ? Locked
      : View;
  const monitoringToneClass =
    monitoringReminder?.tone === "critical" || contest.examStatus === "locked"
      ? styles.runtimeMonitoringCritical
      : monitoringReminder || contest.examStatus === "paused"
        ? styles.runtimeMonitoringWarning
        : styles.runtimeMonitoringNormal;

  return (
    <>
      {contest.cheatDetectionEnabled ? (
        <button
          type="button"
          className={`${styles.runtimeMonitoringMini} ${monitoringToneClass}`}
          onClick={() => setMonitoringOpen(true)}
          aria-label={monitoringLabel}
          title={monitoringLabel}
        >
          <MonitoringIcon size={20} />
        </button>
      ) : null}
      {!awaitingStart && <div className={styles.runtimeTimer} data-testid="exam-deadline" data-end-time={candidateEnd(contest)}>
        <TimeDisplay
          variant="header"
          value={
            contest.examStatus === "submitted" || (Date.parse(candidateEnd(contest)) <= Date.now() + (contest.serverTimeOffsetMs ?? 0))
              ? t("workspace.schedule.ended", "已結束")
              : isCountdownToStart
              ? t("answering.runtimeNav.startsIn", "{{time}} 後開始", { time: timeLeft })
              : timeLeft
          }
        />
      </div>}
      {showRefresh && <IconButton
        kind="ghost"
        size="lg"
        align="bottom"
        label={refreshing ? t("adminOverview.screen.actions.refreshing", "重新整理中") : t("studentDashboard.actions.refresh", "重新整理")}
        onClick={handleRefresh}
        disabled={refreshing}
        aria-busy={refreshing}
        className={refreshing ? refreshStyles.refreshing : undefined}
      >
        <Renew size={20} />
      </IconButton>}
      <ExamModeMonitorModal
        open={monitoringOpen}
        onRequestClose={() => setMonitoringOpen(false)}
      />
    </>
  );
}
