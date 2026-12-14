import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IconButton } from "@carbon/react";
import { OpenPanelLeft } from "@carbon/icons-react";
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
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { useToast } from "@/shared/contexts/ToastContext";
import styles from "./WorkspaceTopNav.module.scss";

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

  const handleCreateClassroom = useCallback(async (name: string, description: string, icon?: string) => {
    const created = await createClassroom({ name, description, icon });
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
