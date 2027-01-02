import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import type { Classroom } from "@/core/entities/classroom.entity";
import { StandaloneMobileNav } from "@/features/app/components/workspace/MobileNavDrawer";
import {
  StandaloneWorkspaceTopBar,
  TeacherWorkspaceFrame,
} from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  createClassroom,
  getClassrooms,
} from "@/infrastructure/api/repositories/classroom.repository";
import { readLastClassroomId } from "@/infrastructure/browser/lastClassroom";
import { useToast } from "@/shared/contexts/ToastContext";
import { EntityMark } from "@/shared/ui/avatar";
import { Add, AppShell, ChevronLeft, Button, ListRow, PageHeader } from "@/shared/ui/kit";
import { ClassroomSkeleton } from "../components/ClassroomSkeleton";
import { CreateClassroomModal } from "../components/CreateClassroomModal";
import { pickLandingClassroom, sortClassroomsByRole } from "../domain/classroomLanding";
import styles from "./ClassroomLandingScreen.module.scss";

type LandingState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; classrooms: Classroom[] };

const ClassroomLandingScreen = () => {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const location = useLocation();
  const entry = location.state as { inaccessibleClassroomId?: string; fromAgent?: boolean } | null;
  const excludedId = entry?.inaccessibleClassroomId;
  const { showToast } = useToast();
  const { user } = useAuth();
  const [state, setState] = useState<LandingState>({ status: "loading" });
  const [createOpen, setCreateOpen] = useState(false);

  const canCreate = user?.role === "teacher" || user?.role === "admin";

  useEffect(() => {
    let cancelled = false;
    getClassrooms("mine")
      .then((classrooms) => {
        if (!cancelled) setState({ status: "ready", classrooms });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreate = async (name: string, description: string, icon?: string) => {
    const created = await createClassroom({ name, description, icon });
    setCreateOpen(false);
    showToast({ kind: "success", title: t("landing.createSuccess", "教室建立成功") });
    navigate(`/classrooms/${created.id}`);
  };

  if (state.status === "loading") return <ClassroomSkeleton />;

  if (state.status === "error") {
    return (
      <TeacherWorkspaceFrame>
        <AppShell
          topBar={<StandaloneWorkspaceTopBar label={t("landing.title", "教室")} />}
          mobileDrawer={<StandaloneMobileNav label={t("landing.title", "教室")} />}
        >
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>{t("loadFailed", "載入教室失敗")}</p>
          </div>
        </AppShell>
      </TeacherWorkspaceFrame>
    );
  }

  const rooms = state.classrooms.filter((c) => c.id !== excludedId);
  // An explicit list request must not bounce straight into the last classroom.
  const fromAgent = canCreate && entry?.fromAgent === true;
  const target = fromAgent ? null : pickLandingClassroom(rooms, user ? readLastClassroomId(user.id) : null);
  if (target) return <Navigate to={`/classrooms/${target.id}`} replace />;

  return (
    <TeacherWorkspaceFrame>
      <AppShell
        topBar={<StandaloneWorkspaceTopBar label={t("landing.title", "教室")} />}
        mobileDrawer={<StandaloneMobileNav label={t("landing.title", "教室")} />}
      >
        <div className={fromAgent ? styles.list : styles.empty}>
          {fromAgent && (
            <PageHeader
              variant="classroom"
              flush
              title={t("agent:classrooms")}
              actions={
                <Button kind="ghost" icon={<ChevronLeft />} onClick={() => navigate(-1)}>
                  {t("agent:workspaceLink")}
                </Button>
              }
            />
          )}
          {rooms.length ? sortClassroomsByRole(rooms).map((room) => (
            <ListRow key={room.id} flush
              leading={<EntityMark name={room.name} icon={room.icon} size="sm" teacher />}
              title={room.name}
              meta={room.isArchived ? t("archived") : room.description || undefined}
              showChevron
              onOpen={() => navigate(`/classrooms/${room.id}`)}
            />
          )) : (
            <p className={styles.emptyTitle}>{t("landing.emptyTitle", "尚未加入任何教室")}</p>
          )}
          {canCreate && !rooms.length ? (
            <Button kind="primary" onClick={() => setCreateOpen(true)}>
              <Add size={16} aria-hidden="true" />
              {t("landing.create", "建立教室")}
            </Button>
          ) : null}
        </div>
        {/* Mounted only while open: the header's switcher has its own. */}
        {canCreate && createOpen && (
          <CreateClassroomModal
            open
            onClose={() => setCreateOpen(false)}
            onSubmit={handleCreate}
          />
        )}
      </AppShell>
    </TeacherWorkspaceFrame>
  );
};

export default ClassroomLandingScreen;
