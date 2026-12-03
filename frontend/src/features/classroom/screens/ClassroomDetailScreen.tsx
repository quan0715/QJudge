import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@carbon/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Education } from "@carbon/icons-react";
import type {
  BoundContest,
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
import { AnnouncementModal } from "../components/AnnouncementModal";
import CreateContestModal from "@/features/classroom/components/CreateContestModal";
import ClassroomAdminLayout, {
  CLASSROOM_PANEL_ALIASES,
  getClassroomPanels,
  type ClassroomAdminPanelId,
} from "@/features/classroom/components/ClassroomAdminLayout";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  forgetLastClassroom,
  rememberLastClassroom,
} from "@/infrastructure/browser/lastClassroom";
import { ClassroomSkeleton } from "../components/ClassroomSkeleton";
import { AnnouncementSection } from "../components/AnnouncementSection";
import { AnnouncementViewModal } from "../components/AnnouncementViewModal";
import { ClassroomContestPreviewModal } from "../components/ClassroomContestPreviewModal";
import { StudentExamsPanel } from "./panels/StudentExamsPanel";
import { TeacherExamsPanel } from "./panels/TeacherExamsPanel";
import { MembersPanel } from "./panels/MembersPanel";
import { GradebookPanel } from "./panels/GradebookPanel";
import { CLASSROOM_OPEN_SETTINGS_QUERY } from "../constants/classroomUrlParams";
import { useTabWithUrlParam } from "@/shared/hooks";
import { ClassroomSettingsModal } from "../components/ClassroomSettingsModal";
import "./ClassroomDetailScreen.scss";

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
  const [previewContest, setPreviewContest] = useState<BoundContest | null>(
    null,
  );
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

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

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
  const shouldReduceMotion = useReducedMotion();
  const prevPanelRef = useRef<ClassroomAdminPanelId>(activePanel);

  useEffect(() => {
    if (prevPanelRef.current === "settings" && activePanel !== "settings") {
      setSettingsModalOpen(false);
    }
    prevPanelRef.current = activePanel;
  }, [activePanel]);

  useEffect(() => {
    if (activePanel === "settings" && isPrivileged) {
      setSettingsModalOpen(true);
    }
  }, [activePanel, isPrivileged]);

  const fetchClassroomData = useCallback(async () => {
    if (!classroomId) return;
    try {
      setLoading(true);
      const data = await getClassroom(classroomId);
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
      setLoading(false);
    }
  }, [classroomId, userId, navigate, showToast, t]);

  const refreshAll = useCallback(async () => {
    await fetchClassroomData();
  }, [fetchClassroomData]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    let active = true;
    if (!classroom || isPrivileged || !isMember) {
      setMyResults(null);
      return;
    }
    void getClassroomMyResults(classroom.id)
      .then((rows) => {
        if (active) setMyResults(rows);
      })
      .catch(() => {
        if (active) setMyResults(null);
      });
    return () => {
      active = false;
    };
  }, [classroom?.id, classroom?.updatedAt, isPrivileged, isMember]);

  useEffect(() => {
    if (searchParams.get(CLASSROOM_OPEN_SETTINGS_QUERY) !== "1") return;
    if (loading || !classroom) return;
    const next = new URLSearchParams(searchParams);
    next.delete(CLASSROOM_OPEN_SETTINGS_QUERY);
    setSearchParams(next, { replace: true });
    if (isPrivileged) {
      setSettingsModalOpen(true);
    }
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
        title: t("classroomDeleted", "教室已刪除"),
      });
      if (userId !== undefined) forgetLastClassroom(userId, classroom.id);
      navigate("/classrooms", { replace: true });
    } catch (error) {
      showToast({
        kind: "error",
        title: t("classroomDeleteFailed", "刪除教室失敗"),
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
      <div className="classroom-admin-empty">
        <Education size={48} className="classroom-admin-empty__icon" />
        <p>
          {loadFailed
            ? t("loadFailed", "載入教室失敗")
            : t("notFound", "找不到教室")}
        </p>
        <Button
          kind="tertiary"
          size="sm"
          onClick={() => navigate("/classrooms")}
        >
          {t("backToClassrooms")}
        </Button>
      </div>
    );
  }

  const showExamsPanel =
    activePanel === "exams" || (activePanel === "settings" && isPrivileged);
  const motionKey = showExamsPanel ? "exams" : activePanel;

  return (
    <>
      <ClassroomAdminLayout>
        <div className="classroom-admin-page">
          <div className="classroom-admin-panel">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={motionKey}
                className="classroom-admin-panel__motion"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                {showExamsPanel &&
                  (isPrivileged ? (
                    <TeacherExamsPanel
                      classroom={classroom}
                      nowMs={nowMs}
                      onOpenContest={handleNavigateContest}
                      onCreateContest={() => setCreateContestOpen(true)}
                    />
                  ) : (
                    <StudentExamsPanel
                      classroom={classroom}
                      myResults={myResults}
                      nowMs={nowMs}
                      onEnterExam={handleNavigateContest}
                      onPreviewExam={setPreviewContest}
                      onViewAllAnnouncements={() =>
                        handlePanelChange("announcements")
                      }
                      onViewAnnouncement={setViewingAnnouncement}
                    />
                  ))}

                {activePanel === "announcements" && (
                  <AnnouncementSection
                    announcements={classroom.announcements}
                    isPrivileged={Boolean(isPrivileged)}
                    onCreateClick={() => {
                      setEditingAnnouncement(null);
                      setAnnouncementModalOpen(true);
                    }}
                    onView={setViewingAnnouncement}
                    description={t(
                      "announcementArchiveSubtitle",
                      "{{count}} 則公告",
                      {
                        count: classroom.announcements.length,
                      },
                    )}
                    groupPinned
                  />
                )}

                {activePanel === "members" && (
                  <MembersPanel classroom={classroom} />
                )}

                {activePanel === "gradebook" && isPrivileged && (
                  <GradebookPanel classroom={classroom} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </ClassroomAdminLayout>

      {isPrivileged && (
        <>
          <CreateContestModal
            open={createContestOpen}
            onClose={() => setCreateContestOpen(false)}
            classroomId={classroom.id}
            onCreated={(contestId) => {
              void handleCreateContest(contestId);
            }}
          />
          <ClassroomSettingsModal
            open={settingsModalOpen}
            onClose={() => {
              setSettingsModalOpen(false);
              if (activePanel === "settings") {
                handlePanelChange("exams");
              }
            }}
            classroom={classroom}
            onRefresh={refreshAll}
            onDeleteClassroom={handleDeleteClassroom}
          />
        </>
      )}

      <ClassroomContestPreviewModal
        contest={previewContest}
        open={Boolean(previewContest)}
        onClose={() => setPreviewContest(null)}
        onEnterContest={(contestId) => {
          setPreviewContest(null);
          handleNavigateContest(contestId);
        }}
      />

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
