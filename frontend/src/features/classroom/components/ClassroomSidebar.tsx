import { isClassroomTeacherRole } from "@/core/entities/classroom.entity";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Bullhorn, Catalog, ChartColumn, Pin, TaskEdit, UserMultiple } from "@/shared/ui/kit/TeacherIcons";
import type { ClassroomAnnouncement, ClassroomDetail } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { TeacherClassroomSwitcher } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { ArrowUpRight, Checkmark, Settings, SidebarItem, UiProvider, type UiIcon, type UiLinkProps, useAppShellDrawer, useAppShellSidebar } from "@/shared/ui/kit";
import { getClassroomPanels, type ClassroomAdminPanelId } from "../domain/classroomPanels";
import styles from "./ClassroomSidebar.module.scss";

const panels: Record<ClassroomAdminPanelId, { fallback: string; icon: UiIcon }> = {
  exams: { fallback: "考試", icon: TaskEdit },
  announcements: { fallback: "公告", icon: Bullhorn },
  members: { fallback: "成員", icon: UserMultiple },
  gradebook: { fallback: "成績總表", icon: ChartColumn },
  settings: { fallback: "教室設定", icon: Settings },
};

type Props = {
  classroom: ClassroomDetail;
  active: ClassroomAdminPanelId;
  isPrivileged?: boolean;
  closeDrawer?: () => void;
  onViewAnnouncement?: (announcement: ClassroomAnnouncement) => void;
};

const STUDENT_ANNOUNCEMENT_LIMIT = 3;

function ClassroomLink({ to, ...props }: UiLinkProps) {
  return <Link {...props} to={to} data-testid={to.endsWith("/settings") ? "classroom-settings-gear" : undefined} />;
}

/** AppShell places this beside the toggle when expanded and in the rail when compact. */
export function ClassroomSidebarTitle({
  classroom, active, isPrivileged = true, closeDrawer, compact = false,
}: Pick<Props, "classroom" | "active" | "isPrivileged" | "closeDrawer"> & { compact?: boolean }) {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const switchLabel = t("switcher.switch", "切換教室");
  const TitleTag = compact || closeDrawer ? "div" : active === "settings" ? "h2" : "h1";
  return (
    <TitleTag
      className={compact ? undefined : styles.courseTitle}
      data-drawer={Boolean(closeDrawer) || undefined}
      aria-label={compact || closeDrawer ? undefined : classroom.name}
      title={switchLabel + " · " + classroom.name}
    >
      <TeacherClassroomSwitcher
        classroomId={classroom.id}
        classroom={classroom}
        teacher={isPrivileged}
        compact={compact}
        side={compact ? "right" : "bottom"}
        onCreateStart={closeDrawer}
        goTo={closeDrawer && ((path) => {
          closeDrawer();
          navigate(path);
        })}
        className={compact ? styles.iconSwitch : styles.switchTrigger}
      />
    </TitleTag>
  );
}

/** The drawer shares the same destinations, but account and assistant controls live in its top bar. */
export function ClassroomSidebar({
  classroom,
  active,
  isPrivileged = true,
  closeDrawer,
  onViewAnnouncement,
}: Props) {
  const { t, i18n } = useTranslation("classroom");
  const { collapsed: sidebarCollapsed } = useAppShellSidebar();
  const collapsed = !closeDrawer && sidebarCollapsed;
  const drawer = useAppShellDrawer();
  const { user } = useAuth();
  const root = "/classrooms/" + classroom.id;

  const navItems = getClassroomPanels(isPrivileged).filter(
    (id) => id !== "settings" || isClassroomTeacherRole(classroom.currentUserRole),
  );

  const recentAnnouncements = useMemo(
    () =>
      [...classroom.announcements]
        .sort((a, b) => Number(b.isPinned) - Number(a.isPinned))
        .slice(0, STUDENT_ANNOUNCEMENT_LIMIT),
    [classroom.announcements],
  );

  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n?.language || "zh-TW", { month: "2-digit", day: "2-digit" }),
    [i18n?.language],
  );

  const canManageBanks = isPrivileged && (user?.role === "teacher" || user?.role === "admin");
  const banksLabel = t("switcher.questionBanks", "題庫");
  const toolRow = {
    className: styles.toolRow,
    compact: collapsed,
    trailing: <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />,
  };

  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined} data-drawer={Boolean(closeDrawer) || undefined}>
      {collapsed && <ClassroomSidebarTitle classroom={classroom} active={active} isPrivileged={isPrivileged} compact />}

      <UiProvider linkComponent={ClassroomLink}>
        <ul className={styles.nav}>
          {navItems.map((id) => {
            const { fallback, icon: Icon } = panels[id];
            const label = t(id === "settings" ? "classroomPage.settingsTitle" : "classroomPage.tabs." + id, fallback);
            const to = id === "settings" ? root + "/settings" : id === "exams" ? root : root + "?panel=" + id;
            const isCurrent = active === id;
            return (
              <li key={id}>
                <SidebarItem
                  to={to}
                  className={styles.row}
                  icon={<Icon size={16} />}
                  label={label}
                  current={isCurrent}
                  trailing={isCurrent && !collapsed ? <Checkmark size={16} aria-hidden="true" /> : undefined}
                  onClick={drawer.open ? undefined : closeDrawer}
                />
              </li>
            );
          })}
        </ul>
      </UiProvider>

      {!closeDrawer && !collapsed && !isPrivileged && recentAnnouncements.length > 0 && (
        <section className={styles.announcementsBlock} aria-label={t("latestAnnouncements", "最新公告")}>
          <div className={styles.announcementsHead}>
            <span className={styles.announcementsLabel}>{t("latestAnnouncements", "最新公告")}</span>
            {classroom.announcements.length > STUDENT_ANNOUNCEMENT_LIMIT && (
              <Link to={root + "?panel=announcements"} className={styles.announcementsAll}>
                {t("exams.viewAll", "查看全部")}
              </Link>
            )}
          </div>
          <ul className={styles.announcementList}>
            {recentAnnouncements.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.announcementBtn}
                  onClick={() => onViewAnnouncement?.(item)}
                >
                  <span className={styles.announcementTitle}>
                    {item.isPinned && <Pin size={12} className={styles.pinIcon} aria-hidden="true" />}
                    <span className={styles.announcementTitleText}>{item.title}</span>
                  </span>
                  <span className={styles.announcementDate}>
                    {dayFormat.format(new Date(item.createdAt))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.tools}>
        {canManageBanks && (
          <Link
            to="/question-banks"
            className={styles.toolRow}
            onClick={closeDrawer}
            aria-label={collapsed ? banksLabel : undefined}
            title={collapsed ? banksLabel : undefined}
          >
            <Catalog size={16} aria-hidden="true" />
            {!collapsed && <span>{banksLabel}</span>}
            {!collapsed && toolRow.trailing}
          </Link>
        )}
        {isPrivileged && <AgentWorkspaceLink classroomId={classroom.id} closeDrawer={closeDrawer} row={toolRow} />}
        {!closeDrawer && <AiAssistantNavButton row={toolRow} />}
      </div>
      {!closeDrawer && (
        <SidebarAccount compact={collapsed} className={collapsed ? styles.iconSwitch : styles.account} />
      )}
    </div>
  );
}
