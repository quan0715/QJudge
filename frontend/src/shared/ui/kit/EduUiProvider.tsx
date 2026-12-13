import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { UiProvider, type AppShellLabels } from "@popcornt/ui";

export const EDU_DEFAULT_APP_SHELL_LABELS: AppShellLabels = {
  openMenu: "開啟選單",
  closeMenu: "關閉選單",
  sidebar: "導覽",
  rail: "工具",
  mobileDrawer: "導覽選單",
  expandSidebar: "展開側欄",
  collapseSidebar: "收合側欄",
  resizeSidePanel: "調整面板寬度",
};

export function EduUiProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("common");
  const labels = useMemo<AppShellLabels>(
    () => ({
      openMenu: t("ui.openMenu", EDU_DEFAULT_APP_SHELL_LABELS.openMenu),
      closeMenu: t("ui.closeMenu", EDU_DEFAULT_APP_SHELL_LABELS.closeMenu),
      sidebar: t("ui.navigation", EDU_DEFAULT_APP_SHELL_LABELS.sidebar),
      rail: t("ui.tools", EDU_DEFAULT_APP_SHELL_LABELS.rail),
      mobileDrawer: t("ui.navigationMenu", EDU_DEFAULT_APP_SHELL_LABELS.mobileDrawer),
      expandSidebar: t("ui.expandSidebar", EDU_DEFAULT_APP_SHELL_LABELS.expandSidebar),
      collapseSidebar: t("ui.collapseSidebar", EDU_DEFAULT_APP_SHELL_LABELS.collapseSidebar),
      resizeSidePanel: t("ui.resizePanel", EDU_DEFAULT_APP_SHELL_LABELS.resizeSidePanel),
    }),
    [t],
  );

  return (
    <UiProvider linkComponent={Link} appShellLabels={labels}>
      {children}
    </UiProvider>
  );
}
