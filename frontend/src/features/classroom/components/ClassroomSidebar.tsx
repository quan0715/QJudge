import { isClassroomTeacherRole } from "@/core/entities/classroom.entity";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Bullhorn, Catalog, ChartColumn, Pin, TaskEdit, UserMultiple } from "@/shared/ui/kit/TeacherIcons";
import type { ClassroomAnnouncement, ClassroomDetail } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { AgentWorkspaceLink } from "@/features/app/components/workspace/AgentWorkspaceLink";
import { AiAssistantNavButton } from "@/features/app/components/workspace/AiAssistantNavButton";
import { SidebarAccount } from "@/features/app/components/workspace/SidebarAccount";
import { TeacherClassroomSwitcher } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { EntityMark } from "@/shared/ui/avatar";
import { Add, ArrowUpRight, Settings, type UiIcon, useAppShellSidebar } from "@/shared/ui/kit";
import type { ClassroomAdminPanelId } from "../domain/classroomPanels";
import styles from "./ClassroomSidebar.module.scss";

type NavItem = {
  id: Exclude<ClassroomAdminPanelId, "settings">;
  fallback: string;
  icon: UiIcon;
  to: string;
};

type Props = {
  classroom: ClassroomDetail;
  active: ClassroomAdminPanelId;
  isPrivileged?: boolean;
  onCreateExam?: () => void;
  onViewAnnouncement?: (announcement: ClassroomAnnouncement) => void;
};

const STUDENT_ANNOUNCEMENT_LIMIT = 3;

/**
 * Wide Course Dossier sidebar on desktop: classroom cover + flush create action at the top,
 * editorial hairline index navigation in the middle (hover arrow-up-right, clean active contrast),
 * student latest announcements when applicable, and hairline workspace tools + account at the foot.
 * Folds cleanly to a 48px icon rail when collapsed.
 */
export function ClassroomSidebar({
  classroom,
  active,
  isPrivileged = true,
  onCreateExam,
  onViewAnnouncement,
}: Props) {
  const { t, i18n } = useTranslation("classroom");
  const { collapsed } = useAppShellSidebar();
  const { user } = useAuth();
  const root = "/classrooms/" + classroom.id;

  const navItems: NavItem[] = [
    {
      id: "exams",
      fallback: "考試",
      icon: TaskEdit,
      to: root,
    },
    {
      id: "announcements",
      fallback: "公告",
      icon: Bullhorn,
      to: root + "?panel=announcements",
    },
    {
      id: "members",
      fallback: "成員",
      icon: UserMultiple,
      to: root + "?panel=members",
    },
    ...(isPrivileged
      ? [
          {
            id: "gradebook" as const,
            fallback: "成績總表",
            icon: ChartColumn,
            to: root + "?panel=gradebook",
          },
        ]
      : []),
  ];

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
  const settingsLabel = t("classroomPage.settingsTitle", "教室設定");
  const quickCreateLabel = t("classroomPage.quickCreateExam", "快速建立考試");
  const createLabel = t("classroomPage.createExam", "建立考試");
  const switchLabel = t("switcher.switch", "切換教室");
  const TitleTag = active === "settings" ? "h2" : "h1";

  return (
    <div className={styles.sidebar} data-collapsed={collapsed || undefined}>
      {collapsed ? (
        <div className={styles.railTop}>
          <TeacherClassroomSwitcher
            classroomId={classroom.id}
            classroom={classroom}
            teacher={isPrivileged}
            compact
            side="right"
            className={styles.iconSwitch}
          />
          {isPrivileged && onCreateExam && (
            <button
              type="button"
              className={styles.iconCreate}
              onClick={onCreateExam}
              data-testid="classroom-sidebar-create-btn"
              aria-label={quickCreateLabel}
              title={quickCreateLabel}
            >
              <Add size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className={styles.cover}>
          <div className={styles.coverTop}>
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
              triggerLabel={switchLabel}
              side="bottom"
              align="end"
              className={styles.switchTrigger}
            />
          </div>
          <TitleTag className={styles.courseTitle}>{classroom.name}</TitleTag>
          {isPrivileged && onCreateExam && (
            <button
              type="button"
              className={styles.quickCreate}
              onClick={onCreateExam}
              data-testid="classroom-create-contest-btn"
            >
              <span>{createLabel}</span>
              <Add size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <ul className={styles.nav}>
        {navItems.map(({ id, fallback, icon: Icon, to }) => {
          const label = t("classroomPage.tabs." + id, fallback);
          const isCurrent = active === id;
          return (
            <li key={id} className={styles.navItem}>
              <Link
                to={to}
                className={styles.row}
                aria-current={isCurrent ? "page" : undefined}
                aria-label={collapsed ? label : undefined}
                title={collapsed ? label : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                {!collapsed && <span className={styles.label}>{label}</span>}
                {!collapsed && !isCurrent && (
                  <ArrowUpRight size={16} className={styles.hoverArrow} aria-hidden="true" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      {!collapsed && !isPrivileged && recentAnnouncements.length > 0 && (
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
              <li key={item.id} className={styles.announcementItem}>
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
            aria-label={collapsed ? banksLabel : undefined}
            title={collapsed ? banksLabel : undefined}
          >
            <Catalog size={16} aria-hidden="true" />
            {!collapsed && <span className={styles.toolLabel}>{banksLabel}</span>}
            {!collapsed && (
              <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
            )}
          </Link>
        )}
        {isPrivileged && isClassroomTeacherRole(classroom.currentUserRole) && (
          <Link
            to={root + "/settings"}
            className={styles.toolRow}
            aria-current={active === "settings" ? "page" : undefined}
            data-testid="classroom-settings-gear"
            aria-label={collapsed ? settingsLabel : undefined}
            title={collapsed ? settingsLabel : undefined}
          >
            <Settings size={16} aria-hidden="true" />
            {!collapsed && <span className={styles.toolLabel}>{settingsLabel}</span>}
            {!collapsed && active !== "settings" && (
              <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />
            )}
          </Link>
        )}
        {isPrivileged && (
          <AgentWorkspaceLink classroomId={classroom.id} row={{
            className: styles.toolRow,
            compact: collapsed,
            trailing: <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />,
          }} />
        )}
        <AiAssistantNavButton
          row={{
            className: styles.toolRow,
            compact: collapsed,
            trailing: <ArrowUpRight size={14} className={styles.hoverArrow} aria-hidden="true" />,
          }}
        />
      </div>

      <SidebarAccount compact={collapsed} className={collapsed ? styles.iconSwitch : styles.account} />
    </div>
  );
}
