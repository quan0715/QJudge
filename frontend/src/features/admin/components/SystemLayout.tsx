import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Grid, Enterprise, ApplicationWeb, ArrowUpRight, User } from "@popcornt/ui";
import { useTranslation } from "react-i18next";

import { UserMenu } from "@/features/app/components/UserMenu";
import AdminShellLayout, { type NavItem } from "@/shared/layout/AdminShellLayout";
import styles from "./SystemLayout.module.scss";

const SECTIONS = [
  { id: "overview", path: "/system", icon: Grid, labelKey: "system.nav.overview", label: "概覽" },
  { id: "users", path: "/system/users", icon: User, labelKey: "system.nav.users", label: "使用者" },
  {
    id: "service-status",
    path: "/system/service-status",
    icon: Enterprise,
    labelKey: "system.nav.serviceStatus",
    label: "服務狀態",
  },
  { id: "ingress", path: "/system/ingress", icon: ApplicationWeb, labelKey: "system.nav.ingress", label: "Ingress" },
  { id: "version", path: "/system/version", icon: ArrowUpRight, labelKey: "system.nav.version", label: "系統版本" },
] as const;

const isCurrentSection = (pathname: string, sectionPath: string) => {
  const current = pathname.replace(/\/+$/, "");
  return current === sectionPath || (sectionPath !== "/system" && current.startsWith(`${sectionPath}/`));
};

const SystemLayout = () => {
  const { t } = useTranslation("admin");
  const { t: tc } = useTranslation("common");
  const location = useLocation();
  const navigate = useNavigate();

  const navItems: NavItem[] = SECTIONS.map((section) => ({
    id: section.id,
    icon: section.icon,
    label: t(section.labelKey, section.label),
    isActive: isCurrentSection(location.pathname, section.path),
    href: section.path,
    onClick: () => navigate(section.path),
  }));

  return (
    <AdminShellLayout
      headerAriaLabel={tc("header.systemAdmin", "系統管理")}
      headerLeft={
        <div className={styles.headerLeft}>
          <Link to="/classrooms" className={styles.brand}>
            QJudge
          </Link>
          <span>{tc("header.systemAdmin", "系統管理")}</span>
        </div>
      }
      headerActions={<UserMenu />}
      sideNavAriaLabel={tc("header.adminNavigation", "管理導覽")}
      navItems={navItems}
    >
      <div className={styles.scroll}>
        <Outlet />
      </div>
    </AdminShellLayout>
  );
};

export default SystemLayout;
