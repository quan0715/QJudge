import { isClassroomTeacherRole } from "@/core/entities/classroom.entity";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { examStepPath } from "@/features/contest/domain/examLifecycle";
import { Add, AppShell, Button, useAppShellDrawer } from "@/shared/ui/kit";
import { AddMembersModal } from "../components/AddMembersModal";
import { ClassroomSettingsMembersPanel } from "../components/ClassroomSettingsMembersPanel";
import { ClassroomContent, ClassroomHeading } from "../components/ClassroomContent";
import { ClassroomSidebar, ClassroomSidebarTitle } from "../components/ClassroomSidebar";
import { ClassroomMobileNav, ClassroomTopBar } from "../components/ClassroomTopBar";
import { TeacherExamList } from "../components/TeacherExamList";
import type { ClassroomAdminPanelId } from "../domain/classroomPanels";
import { GradebookPanel } from "./panels/GradebookPanel";
import { ClassroomSettingsScreen } from "./ClassroomSettingsScreen";

type Props = {
  classroom: ClassroomDetail;
  activePanel: ClassroomAdminPanelId;
  nowMs: number;
  announcements: ReactNode;
  onCreate: () => void;
  onCreateAnnouncement?: () => void;
  onRefresh: () => Promise<void>;
  onArchive: () => Promise<void>;
};

const TAB_FALLBACKS: Record<Exclude<ClassroomAdminPanelId, "settings">, string> = {
  exams: "考試",
  announcements: "公告",
  members: "成員",
  gradebook: "成績總表",
};

function TeacherClassroomBody({
  classroom,
  activePanel,
  nowMs,
  announcements,
  onCreate,
  onCreateAnnouncement,
  onRefresh,
  onArchive,
  onOpenAddMembers,
}: Props & { onOpenAddMembers: () => void }) {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const { narrow } = useAppShellDrawer();

  if (activePanel === "settings") {
    return <ClassroomSettingsScreen classroom={classroom} onArchive={onArchive} onRefresh={onRefresh} />;
  }

  const headerActions =
    activePanel === "exams" ? (
      <Button kind="primary" size={narrow ? undefined : "sm"} onClick={onCreate} data-testid="classroom-create-contest-btn">
        <Add size={16} />
        {t("classroomPage.createExam", "建立考試")}
      </Button>
    ) : activePanel === "announcements" && onCreateAnnouncement ? (
      <Button kind="primary" size={narrow ? undefined : "sm"} onClick={onCreateAnnouncement} data-testid="classroom-create-announcement-btn">
        <Add size={16} />
        {t("createAnnouncement", "發佈公告")}
      </Button>
    ) : undefined;

  const tabTitle = t("classroomPage.tabs." + activePanel, TAB_FALLBACKS[activePanel]);

  return (
    <ClassroomContent>
      <ClassroomHeading classroom={classroom} title={tabTitle} teacher actions={headerActions} />
      {activePanel === "exams" && (
        <TeacherExamList
          contests={classroom.contests}
          nowMs={nowMs}
          onOpen={(id) => navigate(examStepPath(classroom.id, id))}
        />
      )}
      {activePanel === "announcements" && announcements}
      {activePanel === "members" && (
        <ClassroomSettingsMembersPanel
          classroom={classroom}
          onRefresh={onRefresh}
          onOpenAddMembers={onOpenAddMembers}
        />
      )}
      {activePanel === "gradebook" && <GradebookPanel classroom={classroom} />}
    </ClassroomContent>
  );
}

export function TeacherClassroomScreen(props: Props) {
  const { t } = useTranslation("classroom");
  const { classroom, activePanel, onRefresh } = props;
  const [addingMembers, setAddingMembers] = useState(false);

  return (
    <TeacherWorkspaceFrame>
      <AppShell
        sidebarHeaderAlign="section"
        sidebar={<ClassroomSidebar classroom={classroom} active={activePanel} />}
        sidebarLabel={t("classroomPage.navigation", "教室導覽")}
        sidebarBrand={<ClassroomSidebarTitle classroom={classroom} active={activePanel} />}
        topBar={<ClassroomTopBar />}
        mobileDrawer={<ClassroomMobileNav classroom={classroom} active={activePanel} />}
      >
        <TeacherClassroomBody {...props} onOpenAddMembers={() => setAddingMembers(true)} />
      </AppShell>
      {addingMembers && (
        <AddMembersModal
          open
          classroomId={classroom.id}
          canManageRoles={isClassroomTeacherRole(classroom.currentUserRole)}
          onClose={() => setAddingMembers(false)}
          onAdded={() => void onRefresh()}
        />
      )}
    </TeacherWorkspaceFrame>
  );
}
