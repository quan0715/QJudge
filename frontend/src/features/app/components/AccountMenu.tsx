import { helpDestination } from "./helpDestination";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Enterprise, Notebook, IconButton, Login, ApplicationWeb, Logout, Settings } from "@popcornt/ui";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { Avatar } from "@/shared/ui/avatar";
import { ConfirmDialog, Switcher } from "@/shared/ui/kit";


export function AccountMenu({ compact, className, header, settingsOnly, beforeLeave, onClassrooms }: {
  compact: boolean;
  className?: string;
  header?: boolean;
  settingsOnly?: boolean;
  beforeLeave?: (go: () => void) => void;
  onClassrooms?: () => void;
}) {
  const { t, i18n } = useTranslation("common");
  const helpUrl = helpDestination(window.location.hostname, i18n?.resolvedLanguage);
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { avatarUrl, displayName } = useUserPreferences();
  const { open: openSettings } = useSettingsDialog();
  const [confirming, setConfirming] = useState(false);
  if (!user) return header ? (
    <IconButton label={t("button.login")} onClick={() => navigate("/login")}><Login size={20} /></IconButton>
  ) : null;
  const name = displayName?.trim() || user.username || user.email || "User";
  const role = t("user.role." + (user.role ?? "student"));
  const avatar = <Avatar identity={user.id} name={name} url={avatarUrl || undefined} size="sm" />;
  if (settingsOnly) {
    return <IconButton label={t("settings.title")} data-testid="user-menu-toggle-btn" onClick={() => openSettings()}>{avatar}</IconButton>;
  }
  const leave = beforeLeave ?? ((go: () => void) => go());
  const items = [
    ...(onClassrooms ? [{ id: "classrooms", label: t("agent:backToClassrooms"), leading: <ApplicationWeb size={16} /> }] : []),
    ...(header ? [{ id: "identity", label: name, description: role, leading: avatar, disabled: true }] : []),
    { id: "docs", testId: "user-menu-docs-btn", label: t(helpUrl ? "nav.helpCenter" : "nav.documentation"), leading: <Notebook size={16} /> },
    { id: "settings", label: t("settings.title"), leading: <Settings size={16} /> },
    ...(user.role === "admin" ? [{ id: "system", testId: "user-menu-system-btn", label: t("header.systemAdmin", "系統管理"), leading: <Enterprise size={16} /> }] : []),
    ...(import.meta.env.DEV ? [{ id: "storybook", label: "Storybook", leading: <ApplicationWeb size={16} /> }] : []),
    { id: "logout", danger: true, label: t("button.logout"), leading: <Logout size={16} />, action: true, testId: "user-menu-logout-request" },
  ];
  const select = (id: string) => {
    if (id === "classrooms") onClassrooms?.();
    else if (id === "docs") leave(() => helpUrl ? window.location.assign(helpUrl) : navigate("/docs"));
    else if (id === "settings") openSettings();
    else if (id === "system") leave(() => navigate("/system"));
    else if (id === "storybook") leave(() => window.location.assign("/dev/storybook/"));
    else if (id === "logout") setConfirming(true);
  };
  return (
    <>
      <Switcher
        icon={compact ? avatar : undefined}
        leading={compact ? undefined : avatar}
        label={compact ? t("header.userMenu") + " · " + name : name}
        description={compact ? undefined : role}
        className={className}
        side={header ? "bottom" : compact ? "right" : "top"}
        align={compact ? "end" : "start"}
        triggerTestId="user-menu-toggle-btn"
        items={items}
        onSelect={select}
      />
      <ConfirmDialog open={confirming} danger testId="user-menu-logout-modal" confirmTestId="user-menu-logout-confirm" title={t("auth.logout.confirmTitle")} body={<span data-testid="user-menu-logout-message">{t("auth.logout.confirmMessage")}</span>}
        confirmLabel={t("auth.logout.confirmButton")} cancelLabel={t("button.cancel")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          leave(() => { void logout().then(() => navigate("/login")); });
        }} />
    </>
  );
}
