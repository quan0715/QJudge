import React from "react";
import { User, SettingsAdjust, SubjectIcon } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";
import { SettingsModal, type SettingsModalNavItem } from "@/shared/ui/modal";
import { ProfilePanel } from "@/features/auth/components/ProfilePanel";
import { PreferencesPanel } from "@/features/auth/components/PreferencesPanel";
import { MCPSetupPanel } from "@/features/auth/components/settings/MCPSetupPanel";

const ConnectionIcon = ({ size }: { size?: number }) => <SubjectIcon name="network" size={size} />;

const NAV_ITEM_DEFS: (Omit<SettingsModalNavItem, "label"> & { tKey: string; adminOnly?: boolean })[] = [
  { id: "profile",     tKey: "settings.tabs.profile",     icon: User },
  { id: "preferences", tKey: "settings.tabs.preferences", icon: SettingsAdjust },
  { id: "mcp",         tKey: "settings.tabs.mcp",         icon: ConnectionIcon, adminOnly: true },
];

// Memoized panels to prevent re-renders from parent state changes
const MemoProfilePanel = React.memo(ProfilePanel);
const MemoPreferencesPanel = React.memo(PreferencesPanel);
const MemoMCPSetupPanel = React.memo(MCPSetupPanel);

export const SettingsDialog: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isOpen, initialTab, close } = useSettingsDialog();

  const isTeacherOrAdmin = user?.role === "teacher" || user?.role === "admin";

  const navItems: SettingsModalNavItem[] = NAV_ITEM_DEFS.map((item) => ({
    ...item,
    label: t(item.tKey),
    hidden: item.adminOnly ? !isTeacherOrAdmin : false,
  }));

  const visibleItems = navItems.filter((item) => !item.hidden);
  const initialActiveId = visibleItems[initialTab]?.id ?? visibleItems[0]?.id;

  if (!user || !isOpen) return null;

  const renderPanel = (activeId: string) => {
    switch (activeId) {
      case "profile":
        return <MemoProfilePanel />;
      case "preferences":
        return <MemoPreferencesPanel />;
      case "mcp":
        return isTeacherOrAdmin ? <MemoMCPSetupPanel /> : null;
      default:
        return null;
    }
  };

  return (
    <SettingsModal
      open={isOpen}
      onRequestClose={close}
      modalHeading={t("settings.title", "設定")}
      navItems={navItems}
      initialActiveId={initialActiveId}
      renderPanel={renderPanel}
    />
  );
};

export default SettingsDialog;
