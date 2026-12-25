import type { ComponentType, MouseEvent, ReactNode } from "react";
import { AppShell, useAppShellDrawer, useAppShellSidebar } from "@/shared/ui/kit";
import { Close, IconButton, useAppShellLabels } from "@popcornt/ui";
import styles from "./AdminShellLayout.module.scss";

export interface NavItem {
  id: string;
  icon: ComponentType<{ size?: number }>;
  label: string;
  isActive: boolean;
  /** Makes the item a real link, so the keyboard can open it and modified clicks open a new tab. */
  href?: string;
  onClick: () => void;
}

/** A plain left click stays in the app; modified clicks are left to the browser. */
const isPlainLeftClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

interface AdminShellLayoutProps {
  headerAriaLabel: string;
  headerLeft: ReactNode;
  headerActions: ReactNode;
  sideNavAriaLabel: string;
  navItems: NavItem[];
  children: ReactNode;
}

function Navigation({ items, title }: { items: NavItem[]; title: string }) {
  const labels = useAppShellLabels();
  const { close, narrow } = useAppShellDrawer();
  const { collapsed } = useAppShellSidebar();
  const compact = collapsed && !narrow;
  return (
    <div className={styles.links} data-compact={compact || undefined}>
      {narrow && (
        <div className={styles.drawerHeading}>
          <strong>{title}</strong>
          <IconButton label={labels.closeMenu} tooltip={false} onClick={close}><Close /></IconButton>
        </div>
      )}
      {items.map(({ id, label, icon: Icon, href, isActive, onClick }) => {
        const activate = () => {
          if (narrow) close();
          onClick();
        };
        const props = {
          className: styles.item,
          "aria-current": isActive ? "page" as const : undefined,
          "aria-label": label,
          title: compact ? label : undefined,
        };
        const content = <><Icon size={18} />{!compact && <span>{label}</span>}</>;
        return href ? (
          <a key={id} {...props} href={href} onClick={(event) => {
            if (!isPlainLeftClick(event)) return;
            event.preventDefault();
            activate();
          }}>{content}</a>
        ) : (
          <button key={id} type="button" {...props} onClick={activate}>{content}</button>
        );
      })}
    </div>
  );
}

function DesktopHeader({ children }: { children: ReactNode }) {
  return useAppShellDrawer().narrow ? null : children;
}

export default function AdminShellLayout({
  headerAriaLabel, headerLeft, headerActions, sideNavAriaLabel, navItems, children,
}: AdminShellLayoutProps) {
  const header = <header className={styles.header} aria-label={headerAriaLabel}>
    {headerLeft}
    {headerActions}
  </header>;
  return (
    <AppShell
      flush
      storageKey="edu_admin_sidebar_collapsed"
      defaultCollapsed={false}
      sidebarLabel={sideNavAriaLabel}
      sidebar={<Navigation items={navItems} title={sideNavAriaLabel} />}
      topBar={header}
    >
      <DesktopHeader>{header}</DesktopHeader>
      {children}
    </AppShell>
  );
}
