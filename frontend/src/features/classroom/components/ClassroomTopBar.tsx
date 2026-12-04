import { Settings } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { TeacherClassroomSwitcher, TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { FlushToolbar, ToolbarBrand, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import type { ClassroomAdminPanelId } from "./ClassroomAdminLayout";
import styles from "../screens/TeacherClassroomScreen.module.scss";

const tabs = [["exams", "考試"], ["announcements", "公告"], ["members", "成員"], ["gradebook", "成績總表"]] as const;

export function ClassroomTopBar({
  classroom,
  active,
  isPrivileged = true,
}: {
  classroom: ClassroomDetail;
  active: ClassroomAdminPanelId;
  isPrivileged?: boolean;
}) {
  const { t } = useTranslation("classroom");
  const root = "/classrooms/" + classroom.id;
  const visibleTabs = isPrivileged ? tabs : tabs.filter(([id]) => id !== "gradebook");
  return <div className={styles.toolbar}>
    <FlushToolbar label={t("classroomPage.navigation", "教室導覽")}>
      <ToolbarBrand>QJudge@Edu</ToolbarBrand>
      <ToolbarDivider />
      <TeacherClassroomSwitcher classroomId={classroom.id} classroom={classroom} teacher={isPrivileged} />
      <ToolbarDivider />
      {visibleTabs.map(([id, fallback]) => <ToolbarSegment key={id} selected={active === id} to={id === "exams" ? root : root + "?panel=" + id}>
        {t("classroomPage.tabs." + id, fallback)}
      </ToolbarSegment>)}
      <ToolbarSpacer />
      {isPrivileged && (
        <>
          <ToolbarDivider />
          <ToolbarSegment to={root + "/settings"} square selected={active === "settings"} data-testid="classroom-settings-gear" aria-label={t("classroomPage.settingsTitle", "教室設定")}>
            <Settings size={18} />
          </ToolbarSegment>
        </>
      )}
      <TeacherWorkspaceActions />
    </FlushToolbar>
  </div>;
}
