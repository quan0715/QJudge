import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@carbon/react";
import { Add } from "@carbon/icons-react";
import type { Classroom } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useToast } from "@/shared/contexts/ToastContext";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
  createClassroom,
  getClassrooms,
} from "@/infrastructure/api/repositories/classroom.repository";
import { readLastClassroomId } from "@/infrastructure/browser/lastClassroom";
import { pickLandingClassroom } from "../domain/classroomLanding";
import { ClassroomSkeleton } from "../components/ClassroomSkeleton";
import { CreateClassroomModal } from "../components/CreateClassroomModal";
import styles from "./ClassroomLandingScreen.module.scss";

type LandingState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; classrooms: Classroom[] };

const ClassroomLandingScreen = () => {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const location = useLocation();
  const excludedId = (
    location.state as { inaccessibleClassroomId?: string } | null
  )?.inaccessibleClassroomId;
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

  const handleCreate = async (name: string, description: string) => {
    const created = await createClassroom({ name, description });
    setCreateOpen(false);
    showToast({ kind: "success", title: t("landing.createSuccess", "教室建立成功") });
    navigate(`/classrooms/${created.id}`);
  };

  if (state.status === "loading") return <ClassroomSkeleton />;

  if (state.status === "error") {
    return (
      <div className={styles.root}>
        <EmptyState title={t("loadFailed", "載入教室失敗")} />
      </div>
    );
  }

  const target = pickLandingClassroom(
    state.classrooms.filter((c) => c.id !== excludedId),
    user ? readLastClassroomId(user.id) : null,
  );
  if (target) return <Navigate to={`/classrooms/${target.id}`} replace />;

  return (
    <div className={styles.root}>
      <EmptyState
        title={t("landing.emptyTitle", "尚未加入任何教室")}
        action={
          canCreate ? (
            <Button kind="primary" size="md" renderIcon={Add} onClick={() => setCreateOpen(true)}>
              {t("landing.create", "建立教室")}
            </Button>
          ) : undefined
        }
      />
      {/* Mounted only while open: the header's switcher has its own. */}
      {canCreate && createOpen && (
        <CreateClassroomModal
          open
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreate}
        />
      )}
    </div>
  );
};

export default ClassroomLandingScreen;
