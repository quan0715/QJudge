import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { IconButton, Tag } from "@carbon/react";
import {
  ChevronDown,
  Education,
  Home,
  Locked,
  OpenPanelLeft,
  Settings,
  Renew,
  View,
  WarningAltFilled,
} from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { BoundContest, Classroom, ClassroomDetail } from "@/core/entities/classroom.entity";
import {
  createClassroom,
  getClassroom,
  getClassrooms,
} from "@/infrastructure/api/repositories/classroom.repository";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { sortClassroomsByRole } from "@/features/classroom/domain/classroomLanding";
import { CreateClassroomModal } from "@/features/classroom/components/CreateClassroomModal";
import { getClassroomContestAdminPath, getClassroomContestDashboardPath } from "@/features/contest/domain/contestRoutePolicy";
import { shouldLockContestWorkspaceNavigation } from "@/features/contest/domain/contestRuntimePolicy";
import { usePageHeaderActionsSlot } from "@/features/app/contexts/PageHeaderActionsContext";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import { UserMenu } from "@/features/app/components/UserMenu";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { ClassroomSwitcher } from "@/features/app/components/workspace/ClassroomSwitcher";
import { ClassroomTabs } from "@/features/app/components/workspace/ClassroomTabs";
import { contestPageContext } from "@/features/app/components/workspace/contestPageContext";
import { useContestRuntimeMode } from "@/features/contest/hooks";
import { useContest } from "@/features/contest/contexts/ContestContext";
import { useOptionalContest } from "@/features/contest/contexts";
import { candidateEnd } from "@/features/contest/domain/individualTiming";
import { useContestTimers } from "@/features/contest/hooks/useContestTimers";
import { ExamModeMonitorModal } from "@/features/contest/components/modals/ExamModeMonitorModal";
import { useExamMonitoringStatus } from "@/features/contest/contexts/ExamMonitoringStatusContext";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { TimeDisplay } from "@/shared/ui/dashboard";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { useToast } from "@/shared/contexts/ToastContext";
import styles from "./WorkspaceTopNav.module.scss";
import refreshStyles from "@/shared/ui/RefreshAnimation.module.scss";

type MenuKind = "contest" | "contestMode" | null;

const getClassroomRouteId = (pathname: string): string | null => {
  return pathname.match(/^\/classrooms\/([^/]+)/)?.[1] ?? null;
};

const getContestRouteContext = (
  pathname: string,
): { classroomId: string; contestId: string; admin: boolean } | null => {
  const match = pathname.match(/^\/classrooms\/([^/]+)\/contest\/([^/]+)(?:\/(admin))?/);
  if (!match) return null;
  return {
    classroomId: match[1],
    contestId: match[2],
    admin: match[3] === "admin",
  };
};

interface WorkspaceTopNavProps {
  showSidebarControl: boolean;
  previewMode?: boolean;
}

export function WorkspaceTopNav({ showSidebarControl, previewMode = false }: WorkspaceTopNavProps) {
  const { t } = useTranslation("common");
  const { t: tClassroom } = useTranslation("classroom");
  const { user } = useAuth();
  const { showToast } = useToast();
  const { left } = useWorkspace();
  const pageHeaderActions = usePageHeaderActionsSlot();
  const location = useLocation();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  const classroomId = useMemo(
    () => getClassroomRouteId(location.pathname),
    [location.pathname],
  );
  const contestContext = useMemo(
    () => getContestRouteContext(location.pathname),
    [location.pathname],
  );
  const contestRouteId = contestContext?.contestId ?? null;
  const isContestAdminRoute = contestContext?.admin ?? false;
  const isClassroomDetailRoute = useMemo(
    () => /^\/classrooms\/[^/]+\/?$/.test(location.pathname),
    [location.pathname],
  );

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [classroomDetail, setClassroomDetail] = useState<ClassroomDetail | null>(null);
  const [openMenu, setOpenMenu] = useState<MenuKind>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const userId = user?.id;
  const canCreate = user?.role === "teacher" || user?.role === "admin";
  const userLabel = user ? user.profile?.display_name?.trim() || user.username : "";

  useEffect(() => {
    let active = true;
    if (!classroomId) return;
    void getClassroom(classroomId).then((detail) => {
      if (!active) return;
      setClassroomDetail(detail ?? null);
    }).catch(() => {
      if (active) setClassroomDetail(null);
    });
    return () => {
      active = false;
    };
  }, [classroomId]);

  // Every page with the header can switch classrooms; entering another one
  // refreshes the list, so a classroom joined meanwhile shows up.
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
  }, [userId, classroomId, listVersion]);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openMenu]);

  const currentClassroom = useMemo(
    () => {
      if (!classroomId) return null;
      if (classroomDetail?.id === classroomId) return classroomDetail;
      return classrooms.find((item) => item.id === classroomId) ?? null;
    },
    [classroomDetail, classrooms, classroomId],
  );

  const classroomRole = currentClassroom?.currentUserRole ?? null;
  const isClassroomPrivileged =
    classroomRole === "platform_admin" ||
    classroomRole === "owner" ||
    classroomRole === "manager";

  const contests = useMemo(
    () => classroomDetail?.id === classroomId ? classroomDetail.contests : [],
    [classroomDetail, classroomId],
  );
  const currentContest = useMemo(
    () => contests.find((contest) => contest.contestId === contestRouteId) ?? null,
    [contests, contestRouteId],
  );

  const goToClassroom = useCallback((targetId: string) => {
    setOpenMenu(null);
    navigate(`/classrooms/${targetId}`);
  }, [navigate]);

  const handleCreateClassroom = useCallback(async (name: string, description: string) => {
    const created = await createClassroom({ name, description });
    setCreateOpen(false);
    showToast({ kind: "success", title: tClassroom("landing.createSuccess", "教室建立成功") });
    setListVersion((v) => v + 1);
    navigate(`/classrooms/${created.id}`);
  }, [navigate, showToast, tClassroom]);

  const goToContest = useCallback((contest: BoundContest) => {
    if (!classroomId) return;
    setOpenMenu(null);
    navigate(
      isContestAdminRoute
        ? getClassroomContestAdminPath(classroomId, contest.contestId)
        : getClassroomContestDashboardPath(classroomId, contest.contestId),
    );
  }, [classroomId, isContestAdminRoute, navigate]);

  const goToContestHome = useCallback(() => {
    if (!classroomId || !contestRouteId) return;
    setOpenMenu(null);
    navigate(getClassroomContestDashboardPath(classroomId, contestRouteId));
  }, [classroomId, contestRouteId, navigate]);

  const goToContestAdmin = useCallback(() => {
    if (!classroomId || !contestRouteId) return;
    setOpenMenu(null);
    navigate(getClassroomContestAdminPath(classroomId, contestRouteId));
  }, [classroomId, contestRouteId, navigate]);

  const { isRuntime: isRuntimeRoute, isPreview } = useContestRuntimeMode();
  const isRuntime = isRuntimeRoute || previewMode;
  const contestData = useOptionalContest();
  const contestNavigationReadOnly =
    isRuntime || shouldLockContestWorkspaceNavigation(contestData?.contest);
  usePublishPageContext(
    currentClassroom
      ? {
          type: "classroom",
          label: currentClassroom.name,
          ids: { classroom_id: currentClassroom.id },
        }
      : null,
  );
  usePublishPageContext(
    contestPageContext(contestRouteId, contestData?.contest, currentContest),
  );
  const effectiveOpenMenu = contestNavigationReadOnly ? null : openMenu;
  const toggleMenu = useCallback((kind: Exclude<MenuKind, null>) => {
    if (contestNavigationReadOnly) return;
    setOpenMenu((menu) => menu === kind ? null : kind);
  }, [contestNavigationReadOnly]);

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

        {!isRuntime && <BrandLockup className={styles.brand} />}

        <nav
          className={styles.context}
          aria-label={t("workspaceTopNav.contextLabel", "Workspace context")}
          ref={menuRef}
        >
          <ClassroomSwitcher
            label={classroomId ? currentClassroom?.name ?? null : userLabel}
            activeId={classroomId}
            activeIcon={currentClassroom?.icon}
            classrooms={classrooms}
            canCreate={canCreate}
            readOnly={contestNavigationReadOnly}
            onSwitch={goToClassroom}
            onCreate={() => setCreateOpen(true)}
          />

          {isClassroomDetailRoute && classroomId && classroomRole ? (
            <ClassroomTabs
              classroomId={classroomId}
              isPrivileged={isClassroomPrivileged}
            />
          ) : null}

          {contestContext ? (
            <div className={styles.trail}>
              <span className={styles.separator}>/</span>
              <div className={styles.menuAnchor}>
                <button
                  type="button"
                  className={`${styles.contextLink}${contestNavigationReadOnly ? ` ${styles.contextLinkReadOnly}` : ""}`}
                  aria-haspopup={contestNavigationReadOnly ? undefined : "menu"}
                  aria-expanded={effectiveOpenMenu === "contest"}
                  aria-disabled={contestNavigationReadOnly ? "true" : undefined}
                  onClick={() => toggleMenu("contest")}
                >
                  <span>
                    {contestData?.contest?.name ?? currentContest?.contestName ??
                      t("workspaceTopNav.contestFallback", "Contest")}
                  </span>
                  {!contestNavigationReadOnly ? <ChevronDown size={14} /> : null}
                </button>
                {effectiveOpenMenu === "contest" ? (
                  <div className={styles.menu} role="menu">
                    {contests.map((contest) => (
                      <button
                        key={contest.contestId}
                        type="button"
                        role="menuitem"
                          className={`${styles.menuItem}${contest.contestId === contestRouteId ? ` ${styles.menuItemActive}` : ""}`}
                        onClick={() => goToContest(contest)}
                      >
                        <Education size={16} />
                        <span>{contest.contestName}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {isContestAdminRoute ? (
                <>
                  <span className={styles.separator}>/</span>
                  <div className={styles.menuAnchor}>
                    <button
                      type="button"
                      className={`${styles.contextLink}${contestNavigationReadOnly ? ` ${styles.contextLinkReadOnly}` : ""}`}
                      aria-haspopup={contestNavigationReadOnly ? undefined : "menu"}
                      aria-expanded={effectiveOpenMenu === "contestMode"}
                      aria-disabled={contestNavigationReadOnly ? "true" : undefined}
                      onClick={() => toggleMenu("contestMode")}
                    >
                      <span>{t("workspaceTopNav.adminConsole", "管理後台")}</span>
                      {!contestNavigationReadOnly ? <ChevronDown size={14} /> : null}
                    </button>
                    {effectiveOpenMenu === "contestMode" ? (
                      <div className={styles.menu} role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          onClick={goToContestHome}
                        >
                          <Home size={16} />
                          <span>
                            {t("workspaceTopNav.contestHome", "競賽主頁")}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className={`${styles.menuItem} ${styles.menuItemActive}`}
                          onClick={goToContestAdmin}
                        >
                          <Settings size={16} />
                          <span>
                            {t("workspaceTopNav.adminConsole", "管理後台")}
                          </span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </nav>
      </div>

      <div className={styles.actions}>
        {(previewMode || isPreview) && <Tag type="cool-gray" size="sm">{t("workspaceTopNav.previewMode", "預覽模式")}</Tag>}
        {isRuntime && <RuntimeNavExtras />}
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
