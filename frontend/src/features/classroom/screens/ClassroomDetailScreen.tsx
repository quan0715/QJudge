import { isClassroomTeacherRole } from "@/core/entities/classroom.entity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useMatch, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Education } from "@/shared/ui/kit/TeacherIcons";
import type {
  ClassroomAnnouncement,
  ClassroomDetail,
  ClassroomMyResult,
} from "@/core/entities/classroom.entity";
import {
  getClassroomContestAdminPath,
  getClassroomContestDashboardPath,
} from "@/features/contest/domain/contestRoutePolicy";
import { useToast } from "@/shared/contexts/ToastContext";
import {
  getClassroom,
  getClassroomMyResults,
  deleteClassroom,
  deleteAnnouncement,
} from "@/infrastructure/api/repositories/classroom.repository";
import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { EntityMark } from "@/shared/ui/avatar";
import { AppShell, Button, PageHeader, useAppShellDrawer, useAppShellSidebar } from "@/shared/ui/kit";
import { AnnouncementModal } from "../components/AnnouncementModal";
import CreateContestModal from "@/features/classroom/components/CreateContestModal";
import {
  CLASSROOM_PANEL_ALIASES,
  getClassroomPanels,
  type ClassroomAdminPanelId,
} from "@/features/classroom/domain/classroomPanels";
import { ClassroomContent } from "../components/ClassroomContent";
import { ClassroomSidebar, ClassroomSidebarTitle } from "../components/ClassroomSidebar";
import { ClassroomTopBar, ClassroomMobileNav } from "../components/ClassroomTopBar";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  forgetLastClassroom,
  rememberLastClassroom,
} from "@/infrastructure/browser/lastClassroom";
import { ClassroomSkeleton } from "../components/ClassroomSkeleton";
import { AnnouncementSection } from "../components/AnnouncementSection";
import { AnnouncementViewModal } from "../components/AnnouncementViewModal";
import { StudentExamsPanel } from "./panels/StudentExamsPanel";
import { TeacherClassroomScreen } from "./TeacherClassroomScreen";
import { MembersPanel } from "./panels/MembersPanel";
import teacherStyles from "./TeacherClassroomScreen.module.scss";

import { CLASSROOM_OPEN_SETTINGS_QUERY } from "../constants/classroomUrlParams";
import { useTabWithUrlParam } from "@/shared/hooks";

import styles from "./ClassroomDetailScreen.module.scss";

const STUDENT_TAB_FALLBACKS: Record<"exams" | "announcements" | "members", string> = {
  exams: "考試",
  announcements: "公告",
  members: "成員",
};

function StudentClassroomBody({
  classroom,
  activePanel,
  myResults,
  nowMs,
  announcements,
  onEnterExam,
  onViewAllAnnouncements,
  onViewAnnouncement,
}: {
  classroom: ClassroomDetail;
  activePanel: ClassroomAdminPanelId;
  myResults: ClassroomMyResult[] | null;
  nowMs: number;
  announcements: React.ReactNode;
  onEnterExam: (contestId: string) => void;
  onViewAllAnnouncements: () => void;
  onViewAnnouncement: (announcement: ClassroomAnnouncement) => void;
}) {
  const { t } = useTranslation("classroom");
  const { narrow } = useAppShellDrawer();
  const { collapsed } = useAppShellSidebar();
  const showSectionTitle = !narrow && !collapsed;
  const tabKey = activePanel === "announcements" || activePanel === "members" ? activePanel : "exams";
  const tabTitle = t("classroomPage.tabs." + tabKey, STUDENT_TAB_FALLBACKS[tabKey]);

  return (
    <ClassroomContent>
      {!showSectionTitle && (
        <PageHeader
          variant="classroom"
          leading={<EntityMark name={classroom.name} icon={classroom.icon} size="lg" />}
          title={classroom.name}
          meta={narrow ? undefined : classroom.description || undefined}
        />
      )}
      {showSectionTitle && (
        <div className={teacherStyles.sectionBar}>
          <h2 className={teacherStyles.sectionTitle}>{tabTitle}</h2>
        </div>
      )}
      {activePanel === "exams" && (
        <StudentExamsPanel
          classroom={classroom}
          myResults={myResults}
          nowMs={nowMs}
          hideDescription
          hideAnnouncementsRail={showSectionTitle}
          onEnterExam={onEnterExam}
          onViewAllAnnouncements={onViewAllAnnouncements}
          onViewAnnouncement={onViewAnnouncement}
        />
      )}
      {activePanel === "announcements" && announcements}
      {activePanel === "members" && <MembersPanel classroom={classroom} hideHeader />}
    </ClassroomContent>
  );
}

const ClassroomDetailView = ({ classroomId }: { classroomId?: string }) => {
  const { t } = useTranslation("classroom");
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;
  const [searchParams, setSearchParams] = useSearchParams();

  const [classroom, setClassroom] = useState<ClassroomDetail | null>(null);
  const [myResults, setMyResults] = useState<ClassroomMyResult[] | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [createContestOpen, setCreateContestOpen] = useState(false);
  const [viewingAnnouncement, setViewingAnnouncement] =
    useState<ClassroomAnnouncement | null>(null);
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] =
    useState<ClassroomAnnouncement | null>(null);

  const isPrivileged =
    classroom?.currentUserRole === "platform_admin" ||
    classroom?.currentUserRole === "owner" ||
    classroom?.currentUserRole === "manager";
  const isMember = Boolean(classroom?.currentUserRole);

  const settingsPage = useMatch("/classrooms/:classroomId/settings");

  const availablePanels = useMemo<ClassroomAdminPanelId[]>(() => {
    if (!classroom) return getClassroomPanels(true);
    if (isMember) return getClassroomPanels(Boolean(isPrivileged));
    return ["exams"];
  }, [classroom, isMember, isPrivileged]);

  const { activeKey: activePanel, setActiveKey: handlePanelChange } =
    useTabWithUrlParam({
      param: "panel",
      keys: availablePanels,
      defaultKey: "exams",
      aliases: CLASSROOM_PANEL_ALIASES,
    });
  const latestRequest = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const fetchClassroomData = useCallback(async () => {
    if (!classroomId) return;
    const request = ++latestRequest.current;
    const current = () => mounted.current && request === latestRequest.current;
    try {
      setLoading(true);
      const data = await getClassroom(classroomId);
      if (!current()) return;
      if (!data) {
        if (userId !== undefined) forgetLastClassroom(userId, classroomId);
        navigate("/classrooms", {
          replace: true,
          state: { inaccessibleClassroomId: classroomId },
        });
        return;
      }
      if (userId !== undefined) rememberLastClassroom(userId, classroomId);
      setLoadFailed(false);
      setNowMs(Date.now());
      setClassroom(data);
    } catch (error) {
      if (!current()) return;
      setLoadFailed(true);
      showToast({
        kind: "error",
        title: t("loadFailed", "載入教室失敗"),
        subtitle:
          error instanceof Error
            ? error.message
            : t("loadFailedHint", "請稍後再試"),
      });
    } finally {
      if (current()) setLoading(false);
    }
  }, [classroomId, userId, navigate, showToast, t]);

  const refreshAll = useCallback(async () => {
    await fetchClassroomData();
  }, [fetchClassroomData]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // A student may stay on this page after handing in early. Wake once at the
  // next fixed deadline, then let the results endpoint drive polling.
  useEffect(() => {
    if (!classroom || !isMember) return;
    const deadlines = classroom.contests
      .filter((exam) => exam.contestStatus === "published" && exam.automaticResults &&
        !exam.individualDurationMinutes && !exam.resultsPublished)
      .map((exam) => Date.parse(exam.contestEndTime));
    const next = Math.min(...deadlines.filter((end) => end > nowMs));
    const waiting = isPrivileged && deadlines.some((end) => end <= nowMs);
    if (!waiting && !Number.isFinite(next)) return;
    const delay = waiting ? 10000 : Math.min(2 ** 31 - 1, Math.max(0, next - Date.now()) + 1000);
    let active = true;
    const timer = window.setTimeout(async () => {
      if (waiting && document.visibilityState === "visible") {
        const request = latestRequest.current;
        const refreshed = await getClassroom(classroom.id).catch(() => null);
        if (!active || request !== latestRequest.current) return;
        if (refreshed) setClassroom(refreshed);
      }
      setNowMs(Date.now());
    }, delay);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [classroom, isMember, isPrivileged, nowMs]);

  useEffect(() => {
    let active = true;
    if (!classroom || isPrivileged || !isMember) {
      setMyResults(null);
      return;
    }
    let timer: number | undefined;
    const refreshResults = async (retry = false) => {
      try {
        const rows = await getClassroomMyResults(classroom.id);
        if (!active) return;
        setMyResults(rows);
        if (rows.some((row) => row.judging)) {
          timer = window.setTimeout(() => void refreshResults(true), 3000);
        }
      } catch {
        if (!active) return;
        if (retry) {
          timer = window.setTimeout(() => void refreshResults(true), 10000);
        } else {
          setMyResults(null);
        }
      }
    };
    void refreshResults();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [classroom, isPrivileged, isMember, nowMs]);

  useEffect(() => {
    if (searchParams.get(CLASSROOM_OPEN_SETTINGS_QUERY) !== "1") return;
    if (loading || !classroom || isPrivileged) return;
    const next = new URLSearchParams(searchParams);
    next.delete(CLASSROOM_OPEN_SETTINGS_QUERY);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, loading, classroom, isPrivileged]);

  const handleNavigateContest = useCallback(
    (contestId: string) => {
      if (!classroom?.id) return;
      const targetPath = isPrivileged
        ? getClassroomContestAdminPath(classroom.id, contestId)
        : getClassroomContestDashboardPath(classroom.id, contestId);
      navigate(targetPath);
    },
    [classroom?.id, isPrivileged, navigate],
  );

  const handleCreateContest = async (contestId?: string) => {
    if (!contestId) return;
    showToast({
      kind: "success",
      title: t("createContestSuccess", "已建立考試"),
    });
    setCreateContestOpen(false);
    await fetchClassroomData();
    const targetClassroomId = classroomId || classroom?.id;
    if (targetClassroomId) {
      navigate(getClassroomContestAdminPath(targetClassroomId, contestId));
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!classroomId) return;
    try {
      if (!viewingAnnouncement) return;
      await deleteAnnouncement(classroomId, viewingAnnouncement.id);
      showToast({
        kind: "success",
        title: t("announcementDeleted"),
      });
      setViewingAnnouncement(null);
      await fetchClassroomData();
    } catch (error) {
      showToast({
        kind: "error",
        title: t("announcementDeleteFailed"),
        subtitle:
          error instanceof Error
            ? error.message
            : t("loadFailedHint", "請稍後再試"),
      });
    }
  };

  const handleDeleteClassroom = async () => {
    if (!classroom?.id) return;
    try {
      await deleteClassroom(classroom.id);
      showToast({
        kind: "success",
        title: t("classroomPage.archived", "教室已封存"),
      });
      if (userId !== undefined) forgetLastClassroom(userId, classroom.id);
      navigate("/classrooms", { replace: true });
    } catch (error) {
      showToast({
        kind: "error",
        title: t("classroomPage.archiveFailed", "無法封存教室"),
        subtitle:
          error instanceof Error
            ? error.message
            : t("loadFailedHint", "請稍後再試"),
      });
    }
  };

  if (loading && !classroom) return <ClassroomSkeleton />;

  if (!classroom) {
    return (
      <div className={styles.empty}>
        <Education size={48} className={styles.emptyIcon} />
        <p>
          {loadFailed
            ? t("loadFailed", "載入教室失敗")
            : t("notFound", "找不到教室")}
        </p>
        <Button
          kind="secondary"
          size="sm"
          onClick={() => navigate("/classrooms")}
        >
          {t("backToClassrooms")}
        </Button>
      </div>
    );
  }

  const root = "/classrooms/" + classroom.id;
  const canConfigure = isClassroomTeacherRole(classroom.currentUserRole);
  if (canConfigure && !settingsPage && (activePanel === "settings" || searchParams.get(CLASSROOM_OPEN_SETTINGS_QUERY) === "1")) {
    return <Navigate replace to={root + "/settings"} />;
  }
  if (!canConfigure && (settingsPage || activePanel === "settings")) return <Navigate replace to={root} />;

  const announcements = (
    <AnnouncementSection announcements={classroom.announcements} isPrivileged={Boolean(isPrivileged)}
      onCreateClick={() => { setEditingAnnouncement(null); setAnnouncementModalOpen(true); }}
      onView={setViewingAnnouncement} groupPinned hideHeader
      description={!isPrivileged ? t("announcementArchiveSubtitle", "{{count}} 則公告", { count: classroom.announcements.length }) : undefined} />
  );
  return (
    <>
      {isPrivileged ? <TeacherClassroomScreen classroom={classroom} activePanel={settingsPage ? "settings" : activePanel}
        nowMs={nowMs} announcements={announcements} onCreate={() => setCreateContestOpen(true)}
        onCreateAnnouncement={() => { setEditingAnnouncement(null); setAnnouncementModalOpen(true); }}
        onRefresh={refreshAll} onArchive={handleDeleteClassroom} /> : (
        <TeacherWorkspaceFrame>
          <AppShell
            sidebar={
              <ClassroomSidebar
                classroom={classroom}
                active={activePanel}
                isPrivileged={false}
                onViewAnnouncement={setViewingAnnouncement}
              />
            }
            sidebarLabel={t("classroomPage.navigation", "教室導覽")}
            sidebarBrand={<ClassroomSidebarTitle classroom={classroom} active={activePanel} isPrivileged={false} />}
            topBar={<ClassroomTopBar />}
            mobileDrawer={<ClassroomMobileNav classroom={classroom} active={activePanel} isPrivileged={false} />}
          >
            <StudentClassroomBody
              classroom={classroom}
              activePanel={activePanel}
              myResults={myResults}
              nowMs={nowMs}
              announcements={announcements}
              onEnterExam={handleNavigateContest}
              onViewAllAnnouncements={() => handlePanelChange("announcements")}
              onViewAnnouncement={setViewingAnnouncement}
            />
          </AppShell>
        </TeacherWorkspaceFrame>
      )}
      {isPrivileged && createContestOpen && <CreateContestModal open onClose={() => setCreateContestOpen(false)}
        classroomId={classroom.id} onCreated={(contestId) => void handleCreateContest(contestId)} />}

      <AnnouncementViewModal
        announcement={viewingAnnouncement}
        canEdit={Boolean(isPrivileged)}
        onClose={() => setViewingAnnouncement(null)}
        onEdit={() => {
          setEditingAnnouncement(viewingAnnouncement);
          setViewingAnnouncement(null);
          setAnnouncementModalOpen(true);
        }}
        onDelete={() => {
          void handleDeleteAnnouncement();
        }}
      />

      <AnnouncementModal
        open={announcementModalOpen}
        classroomId={classroomId || ""}
        announcement={editingAnnouncement}
        onClose={() => setAnnouncementModalOpen(false)}
        onSaved={() => {
          setAnnouncementModalOpen(false);
          void fetchClassroomData();
        }}
      />
    </>
  );
};

export default function ClassroomDetailScreen() {
  const { classroomId } = useParams<{ classroomId: string }>();
  return <ClassroomDetailView key={classroomId} classroomId={classroomId} />;
}
