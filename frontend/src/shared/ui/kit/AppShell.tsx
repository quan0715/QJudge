import {
  AppShell as SharedShell,
  AppShellSidePanel as SharedPanel,
  UiProvider,
  type AppShellProps,
  type AppShellSidePanelProps,
} from "@popcornt/ui";

export { AppShellMenuButton, AppShellSecondary } from "@popcornt/ui";

const labels = {
  openMenu: "開啟選單",
  closeMenu: "關閉選單",
  sidebar: "導覽",
  rail: "工具",
  mobileDrawer: "導覽選單",
  expandSidebar: "展開側欄",
  collapseSidebar: "收合側欄",
  resizeSidePanel: "調整面板寬度",
};

type EduShellProps = Omit<AppShellProps, "compactSidebar"> & {
  flush?: boolean;
  compactSidebar?: boolean | { collapsed: boolean; onToggle: () => void };
};

export function AppShell({ flush, compactSidebar, ...props }: EduShellProps) {
  const controlled = typeof compactSidebar === "object" ? compactSidebar : undefined;
  return (
    <UiProvider appShellLabels={labels}>
      <SharedShell
        storageKey="edu_sidebar_collapsed"
        panelStyle={flush ? "flush" : "rounded"}
        compactSidebar={Boolean(compactSidebar)}
        collapsed={controlled?.collapsed}
        onCollapsedChange={controlled?.onToggle}
        {...props}
      />
    </UiProvider>
  );
}

export function AppShellSidePanel(props: AppShellSidePanelProps) {
  return <SharedPanel resizeLabel={labels.resizeSidePanel} {...props} />;
}
