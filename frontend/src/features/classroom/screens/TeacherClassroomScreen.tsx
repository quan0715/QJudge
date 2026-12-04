import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Add } from "@carbon/icons-react";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { examStepPath } from "@/features/contest/domain/examLifecycle";
import { EntityMark } from "@/shared/ui/avatar";
import { AppShell, Button, PageHeader } from "@/shared/ui/kit";
import { AddMembersModal } from "../components/AddMembersModal";
import { ClassroomSettingsMembersPanel } from "../components/ClassroomSettingsMembersPanel";
import { ClassroomTopBar } from "../components/ClassroomTopBar";
import { TeacherExamList } from "../components/TeacherExamList";
import type { ClassroomAdminPanelId } from "../components/ClassroomAdminLayout";
import { GradebookPanel } from "./panels/GradebookPanel";
import { ClassroomSettingsScreen } from "./ClassroomSettingsScreen";
import styles from "./TeacherClassroomScreen.module.scss";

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

export function TeacherClassroomScreen({ classroom, activePanel, nowMs, announcements, onCreate, onCreateAnnouncement, onRefresh, onArchive }: Props) {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const [addingMembers, setAddingMembers] = useState(false);
  const students = classroom.members.filter((member) => member.role === "student").length;
  const tas = classroom.members.filter((member) => member.role === "ta").length;
  const actions =
    activePanel === "exams" ? (
      <Button kind="primary" onClick={onCreate} data-testid="classroom-create-contest-btn">
        <Add size={16} />
        {t("classroomPage.createExam", "建立考試")}
      </Button>
    ) : activePanel === "announcements" && onCreateAnnouncement ? (
      <Button kind="primary" onClick={onCreateAnnouncement} data-testid="classroom-create-announcement-btn">
        <Add size={16} />
        {t("createAnnouncement", "發佈公告")}
      </Button>
    ) : undefined;
  return <TeacherWorkspaceFrame>
    <AppShell topBar={<ClassroomTopBar classroom={classroom} active={activePanel} />}>
      {activePanel === "settings"
        ? <ClassroomSettingsScreen classroom={classroom} onArchive={onArchive} onRefresh={onRefresh} />
        : <>
          <PageHeader variant="classroom" leading={<EntityMark name={classroom.name} identity={classroom.id} icon={classroom.icon} size="lg" teacher />}
            title={classroom.name} meta={<>{classroom.description && <><span>{classroom.description}</span> · </>}{t("classroomPage.memberCounts", "學生 {{students}} 人 · 助教 {{tas}} 人", { students, tas })}</>}
            actions={actions} />
          <div className={styles.content}>
            {activePanel === "exams" && <TeacherExamList contests={classroom.contests} nowMs={nowMs} onOpen={(id) => navigate(examStepPath(classroom.id, id))} />}
            {activePanel === "announcements" && announcements}
            {activePanel === "members" && <ClassroomSettingsMembersPanel classroom={classroom} onRefresh={onRefresh} onOpenAddMembers={() => setAddingMembers(true)} />}
            {activePanel === "gradebook" && <GradebookPanel classroom={classroom} />}
          </div>
        </>}
    </AppShell>
    {addingMembers && <AddMembersModal open classroomId={classroom.id} reservedUsernames={[classroom.ownerUsername]}
      onClose={() => setAddingMembers(false)} onAdded={() => void onRefresh()} />}
  </TeacherWorkspaceFrame>;
}
