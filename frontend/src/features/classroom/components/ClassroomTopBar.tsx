import { isClassroomTeacherRole } from "@/core/entities/classroom.entity";
import { Bullhorn, Catalog, ChartColumn, TaskEdit, UserMultiple } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import {
  TeacherBrand,
  TeacherClassroomSwitcher,
  TeacherWorkspaceActions,
} from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { EntityMark } from "@/shared/ui/avatar";
import {
  Add,
  ArrowUpRight,
  Close,
  Settings,
  type UiIcon,
  FlushToolbar,
  ToolbarSpacer,
  useAppShellDrawer,
} from "@/shared/ui/kit";
import type { ClassroomAdminPanelId } from "../domain/classroomPanels";
import styles from "../screens/TeacherClassroomScreen.module.scss";
import mobileStyles from "./ClassroomMobileNav.module.scss";

const navTabs: Array<{
  id: Exclude<ClassroomAdminPanelId, "settings">;
  fallback: string;
  icon: UiIcon;
}> = [
  { id: "exams", fallback: "考試", icon: TaskEdit },
  { id: "announcements", fallback: "公告", icon: Bullhorn },
  { id: "members", fallback: "成員", icon: UserMultiple },
  { id: "gradebook", fallback: "成績總表", icon: ChartColumn },
];

export function ClassroomMobileNav({
  classroom,
  active,
  isPrivileged = true,
  onCreateExam,
}: {
  classroom: ClassroomDetail;
  active: ClassroomAdminPanelId;
  isPrivileged?: boolean;
  onCreateExam?: () => void;
}) {
  const { t } = useTranslation("classroom");
  const { close } = useAppShellDrawer();
  const { user } = useAuth();
  const navigate = useNavigate();
  const root = "/classrooms/" + classroom.id;
  const visibleTabs = isPrivileged ? navTabs : navTabs.filter((tab) => tab.id !== "gradebook");
  const canManageBanks = isPrivileged && (user?.role === "teacher" || user?.role === "admin");

  return (
    <nav className={mobileStyles.drawerNav} aria-label={t("classroomPage.navigation", "教室導覽")}>
      <div className={mobileStyles.drawerHead}>
        <TeacherBrand />
        <button type="button" className={mobileStyles.closeBtn} aria-label="關閉選單" onClick={close}>
          <Close size={16} aria-hidden="true" />
        </button>
      </div>

      <div className={mobileStyles.cover}>
        <div className={mobileStyles.coverTop}>
          <EntityMark
            name={classroom.name}
            icon={classroom.icon}
            size="md"
            teacher={isPrivileged}
          />
          <TeacherClassroomSwitcher
            classroomId={classroom.id}
            classroom={classroom}
            teacher={isPrivileged}
            hideLeading
            triggerLabel={t("switcher.switch", "切換教室")}
            side="bottom"
            align="end"
            onCreateStart={close}
            goTo={(path) => {
              close();
              navigate(path);
            }}
            className={mobileStyles.switchTrigger}
          />
        </div>
        <div className={mobileStyles.courseTitle}>{classroom.name}</div>
        {isPrivileged && onCreateExam && (
          <button
            type="button"
            className={mobileStyles.quickCreate}
            onClick={() => {
              close();
              onCreateExam();
            }}
          >
            <span>{t("classroomPage.createExam", "建立考試")}</span>
            <Add size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <ul className={mobileStyles.nav}>
        {visibleTabs.map(({ id, fallback, icon: Icon }) => {
          const isCurrent = active === id;
          return (
            <li key={id} className={mobileStyles.navItem}>
              <Link
                to={id === "exams" ? root : root + "?panel=" + id}
                className={mobileStyles.row}
                aria-current={isCurrent ? "page" : undefined}
                onClick={close}
              >
                <Icon size={16} aria-hidden="true" />
                <span className={mobileStyles.label}>{t("classroomPage.tabs." + id, fallback)}</span>
                {!isCurrent && <ArrowUpRight size={15} className={mobileStyles.goArrow} aria-hidden="true" />}
              </Link>
            </li>
          );
        })}
      </ul>

      {isPrivileged && (
        <div className={mobileStyles.tools}>
          {canManageBanks && (
            <Link to="/question-banks" className={mobileStyles.toolRow} onClick={close}>
              <Catalog size={16} aria-hidden="true" />
              <span className={mobileStyles.label}>{t("switcher.questionBanks", "題庫")}</span>
              <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />
            </Link>
          )}
          {isClassroomTeacherRole(classroom.currentUserRole) && (
            <Link
              to={root + "/settings"}
              className={mobileStyles.toolRow}
              aria-current={active === "settings" ? "page" : undefined}
              onClick={close}
            >
              <Settings size={16} aria-hidden="true" />
              <span className={mobileStyles.label}>{t("classroomPage.settingsTitle", "教室設定")}</span>
              {active !== "settings" && (
                <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />
              )}
            </Link>
          )}
          <AgentWorkspaceLink classroomId={classroom.id} closeDrawer={close} row={{
            className: mobileStyles.toolRow,
            trailing: <ArrowUpRight size={14} className={mobileStyles.goArrow} aria-hidden="true" />,
          }} />
        </div>
      )}
    </nav>
  );
}

/** Phone-only bar above the main card when the classroom sidebar becomes a drawer. */
export function ClassroomTopBar() {
  const { t } = useTranslation("classroom");
  return (
    <div className={styles.toolbar}>
      <FlushToolbar label={t("classroomPage.navigation", "教室導覽")}>
        <TeacherBrand />
        <ToolbarSpacer />
        <TeacherWorkspaceActions />
      </FlushToolbar>
    </div>
  );
}
