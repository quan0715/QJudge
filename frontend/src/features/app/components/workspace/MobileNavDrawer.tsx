import type { ReactNode } from "react";
import { Add, Notebook, Close } from "@popcornt/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import type { Classroom } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { AgentWorkspaceLink } from "./AgentWorkspaceLink";
import { useClassroomCreation } from "./useClassroomCreation";
import { sortClassroomsByRole } from "@/features/classroom/domain/classroomLanding";
import { getClassrooms } from "@/infrastructure/api/repositories/classroom.repository";
import { EntityMark } from "@/shared/ui/avatar";
import { useAppShellDrawer } from "@/shared/ui/kit";
import styles from "./MobileNavDrawer.module.scss";

/** Top bar inside the push-aside drawer, aligned to the 48px shell height. */
export function MobileNavHeader({
  leading,
  title,
  to,
  onClick,
}: {
  leading?: ReactNode;
  title: ReactNode;
  to?: string;
  onClick?: () => void;
}) {
  const { close } = useAppShellDrawer();
  const content = (
    <>
      {leading && <span className={styles.headerLeading}>{leading}</span>}
      <span className={styles.headerTitle}>{title}</span>
    </>
  );
  return (
    <div className={styles.header}>
      {to ? (
        <Link
          to={to}
          className={styles.headerLink}
          onClick={() => {
            onClick?.();
            close();
          }}
        >
          {content}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          className={styles.headerLink}
          onClick={() => {
            onClick();
            close();
          }}
        >
          {content}
        </button>
      ) : (
        <div className={styles.headerStatic}>{content}</div>
      )}
      <button
        type="button"
        className={styles.closeBtn}
        aria-label="關閉選單"
        onClick={close}
      >
        <Close size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Grouped navigation block with optional section title and hairline bottom divider. */
export function MobileNavSection({
  title,
  children,
}: {
  title?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.section}>
      {title && <h2 className={styles.sectionTitle}>{title}</h2>}
      <div className={styles.list}>{children}</div>
    </section>
  );
}

/** Touch-friendly navigation item that closes the drawer when activated. */
export function MobileNavItem({
  leading,
  label,
  to,
  active = false,
  onClick,
}: {
  leading?: ReactNode;
  label: ReactNode;
  to?: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const { close } = useAppShellDrawer();
  const className = styles.item;
  const inner = (
    <>
      {leading && <span className={styles.itemLeading}>{leading}</span>}
      <span className={styles.itemLabel}>{label}</span>
    </>
  );

  if (to !== undefined) {
    return (
      <Link
        to={to}
        className={className}
        aria-current={active ? "page" : undefined}
        onClick={() => {
          onClick?.();
          close();
        }}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-current={active ? "page" : undefined}
      onClick={() => {
        onClick?.();
        close();
      }}
    >
      {inner}
    </button>
  );
}

/** Drawer section listing the user's classrooms, create-classroom trigger, and question banks. */
export function ClassroomSwitcherDrawerSection({
  classroomId,
  classroom,
  currentSection = "classroom",
  goTo,
  teacher = true,
}: {
  classroomId?: string;
  classroom?: Pick<Classroom, "id" | "name" | "icon">;
  currentSection?: "classroom" | "banks";
  goTo?: (path: string) => void;
  teacher?: boolean;
}) {
  const { t } = useTranslation("classroom");
  const { user } = useAuth();
  const navigate = useNavigate();
  const go = goTo ?? navigate;
  const startCreation = useClassroomCreation();
  const { close } = useAppShellDrawer();
  const key = ["teacher-classrooms", user?.id];
  const { data: classrooms = [] } = useQuery({
    queryKey: key,
    queryFn: () => getClassrooms("mine"),
    select: sortClassroomsByRole,
    enabled: !!user,
  });

  const items = classroom && classroomId && !classrooms.some((item) => item.id === classroomId)
    ? [{ ...classroom, id: classroomId }, ...classrooms]
    : classrooms;

  const canManage = user?.role === "teacher" || user?.role === "admin";

  return (
    <MobileNavSection title={t("switcher.label", "切換教室")}>
      {items.map((item) => (
        <MobileNavItem
          key={item.id}
          leading={<EntityMark name={item.name} icon={item.icon} size="sm" teacher={teacher} />}
          label={item.name}
          active={Boolean(classroomId && item.id === classroomId && currentSection === "classroom")}
          onClick={() => go("/classrooms/" + item.id)}
        />
      ))}
      {canManage && (
        <>
          <MobileNavItem
            leading={<Add size={16} aria-hidden="true" />}
            label={t("switcher.create", "建立教室")}
            onClick={() => startCreation(go)}
          />
          <MobileNavItem
            leading={<Notebook size={16} aria-hidden="true" />}
            label={t("switcher.questionBanks", "題庫")}
            active={currentSection === "banks"}
            onClick={() => go("/question-banks")}
          />
          {teacher && <AgentWorkspaceLink row={{ className: styles.item }} classroomId={classroomId}
            closeDrawer={close} goTo={goTo} />}
        </>
      )}
    </MobileNavSection>
  );
}

/** Mobile drawer content for standalone workspace pages such as Landing and Question Banks. */
export function StandaloneMobileNav({
  label,
  currentSection = "classroom",
}: {
  label: string;
  currentSection?: "classroom" | "banks";
}) {
  return (
    <nav className={styles.nav} aria-label={label}>
      <MobileNavHeader title={label} />
      <ClassroomSwitcherDrawerSection currentSection={currentSection} />
    </nav>
  );
}
