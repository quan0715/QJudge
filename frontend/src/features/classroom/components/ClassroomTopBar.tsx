import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { TeacherWorkspaceActions } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { Close, FlushToolbar, ToolbarSpacer, useAppShellDrawer } from "@/shared/ui/kit";
import { ClassroomSidebar, ClassroomSidebarTitle } from "./ClassroomSidebar";
import type { ClassroomAdminPanelId } from "../domain/classroomPanels";
import styles from "../screens/TeacherClassroomScreen.module.scss";
import mobileStyles from "./ClassroomMobileNav.module.scss";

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
  const { close } = useAppShellDrawer();
  return (
    <nav className={mobileStyles.drawerNav} aria-label={t("classroomPage.navigation", "教室導覽")}>
      <div className={mobileStyles.drawerHead}>
        <ClassroomSidebarTitle classroom={classroom} active={active} isPrivileged={isPrivileged} closeDrawer={close} />
        <button type="button" className={mobileStyles.closeBtn} aria-label="關閉選單" onClick={close}>
          <Close size={16} aria-hidden="true" />
        </button>
      </div>

      <ClassroomSidebar classroom={classroom} active={active} isPrivileged={isPrivileged} closeDrawer={close} />
    </nav>
  );
}

/** Phone-only bar above the main card when the classroom sidebar becomes a drawer. */
export function ClassroomTopBar() {
  const { t } = useTranslation("classroom");
  return (
    <div className={styles.toolbar}>
      <FlushToolbar label={t("classroomPage.navigation", "教室導覽")}>
        <ToolbarSpacer />
        <TeacherWorkspaceActions />
      </FlushToolbar>
    </div>
  );
}
