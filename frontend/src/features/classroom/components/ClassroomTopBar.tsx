import { Settings } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import {
  ClassroomSwitcherDrawerSection,
  MobileNavHeader,
  MobileNavItem,
  MobileNavSection,
} from "@/features/app/components/workspace/MobileNavDrawer";
import { TeacherBrand, TeacherClassroomSwitcher, TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { EntityMark } from "@/shared/ui/avatar";
import { AppShellMenuButton, FlushToolbar, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import type { ClassroomAdminPanelId } from "../domain/classroomPanels";
import styles from "../screens/TeacherClassroomScreen.module.scss";

const tabs = [["exams", "考試"], ["announcements", "公告"], ["members", "成員"], ["gradebook", "成績總表"]] as const;

export function ClassroomMobileNav({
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

  return (
    <nav aria-label={t("classroomPage.navigation", "教室導覽")}>
      <MobileNavHeader
        leading={<EntityMark name={classroom.name} identity={classroom.id} icon={classroom.icon} size="sm" teacher={isPrivileged} />}
        title={classroom.name}
        to={root}
      />
      <MobileNavSection title={t("classroomPage.navigation", "教室導覽")}>
        {visibleTabs.map(([id, fallback]) => (
          <MobileNavItem
            key={id}
            label={t("classroomPage.tabs." + id, fallback)}
            to={id === "exams" ? root : root + "?panel=" + id}
            active={active === id}
          />
        ))}
        {isPrivileged && (
          <MobileNavItem
            leading={<Settings size={16} aria-hidden="true" />}
            label={t("classroomPage.settingsTitle", "教室設定")}
            to={root + "/settings"}
            active={active === "settings"}
          />
        )}
      </MobileNavSection>
      <ClassroomSwitcherDrawerSection classroomId={classroom.id} classroom={classroom} teacher={isPrivileged} />
    </nav>
  );
}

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
      <AppShellMenuButton />
      <TeacherBrand />
      <span className={styles.desktopNav}>
        <ToolbarDivider />
        <span className={styles.classroomSwitcherWrap}>
          <TeacherClassroomSwitcher classroomId={classroom.id} classroom={classroom} teacher={isPrivileged} />
        </span>
        <ToolbarDivider />
        {visibleTabs.map(([id, fallback]) => <ToolbarSegment key={id} selected={active === id} to={id === "exams" ? root : root + "?panel=" + id}>
          {t("classroomPage.tabs." + id, fallback)}
        </ToolbarSegment>)}
      </span>
      <ToolbarSpacer />
      {isPrivileged && (
        <span className={styles.desktopNav}>
          <ToolbarDivider />
          <ToolbarSegment to={root + "/settings"} square selected={active === "settings"} data-testid="classroom-settings-gear" aria-label={t("classroomPage.settingsTitle", "教室設定")}>
            <Settings size={18} />
          </ToolbarSegment>
        </span>
      )}
      <TeacherWorkspaceActions />
    </FlushToolbar>
  </div>;
}
