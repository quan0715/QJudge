import { helpDestination } from "../helpDestination";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BareMetalServer, Book, Code, Logout, Settings } from "@carbon/icons-react";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { Avatar } from "@/shared/ui/avatar";
import { ConfirmDialog, Switcher } from "@/shared/ui/kit";

/** The signed-in teacher at the foot of the sidebar: avatar, name and role, with the account menu above it. */
export function SidebarAccount({ compact, className }: { compact: boolean; className?: string }) {
  const { t, i18n } = useTranslation("common");
  const helpUrl = helpDestination(window.location.hostname, i18n?.resolvedLanguage);
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { avatarUrl, displayName } = useUserPreferences();
  const { open: openSettings } = useSettingsDialog();
  const [confirming, setConfirming] = useState(false);
  if (!user) return null;
  const name = displayName?.trim() || user.username || user.email || "User";
  const role = t("user.role." + (user.role ?? "student"));
  const avatar = <Avatar identity={user.id} name={name} url={avatarUrl || undefined} size="sm" />;
  const items = [
    { id: "docs", label: t(helpUrl ? "nav.helpCenter" : "nav.documentation"), leading: <Book size={16} /> },
    { id: "settings", label: t("settings.title"), leading: <Settings size={16} /> },
    ...(user.role === "admin" ? [{ id: "system", label: t("header.systemAdmin", "系統管理"), leading: <BareMetalServer size={16} /> }] : []),
    ...(import.meta.env.DEV ? [{ id: "storybook", label: "Storybook", leading: <Code size={16} /> }] : []),
    { id: "logout", label: t("button.logout"), leading: <Logout size={16} />, action: true, testId: "user-menu-logout-request" },
  ];
  const select = (id: string) => {
    if (id === "docs" && helpUrl) window.location.assign(helpUrl);
    else if (id === "docs") navigate("/docs");
    else if (id === "settings") openSettings();
    else if (id === "system") navigate("/system");
    else if (id === "storybook") window.location.assign("/dev/storybook/");
    else if (id === "logout") setConfirming(true);
  };
  return (
    <>
      {compact ? (
        <Switcher icon={avatar} label={t("header.userMenu")} className={className} side="right" align="end"
          triggerTestId="user-menu-toggle-btn" items={items} onSelect={select} />
      ) : (
        <Switcher leading={avatar} label={name} description={role} className={className} side="top"
          triggerTestId="user-menu-toggle-btn" items={items} onSelect={select} />
      )}
      <ConfirmDialog open={confirming} danger testId="user-menu-logout-modal" confirmTestId="user-menu-logout-confirm" title={t("auth.logout.confirmTitle")} body={t("auth.logout.confirmMessage")}
        confirmLabel={t("auth.logout.confirmButton")} cancelLabel={t("button.cancel")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void logout().then(() => navigate("/login"));
        }} />
    </>
  );
}
