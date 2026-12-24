import { helpDestination } from "./helpDestination";
import { useState, useEffect, useRef } from "react";
import {
  HeaderGlobalAction,
  HeaderPanel,
} from "@carbon/react";
import {
  Login,
  Logout,
  Code,
  Book,
  Settings,
  BareMetalServer,
} from "@carbon/icons-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";
import { useTranslation } from "react-i18next";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { useContestRuntimeMode } from "@/features/contest/hooks";
import { ConfirmDialog } from "@/shared/ui/kit";
import { Avatar } from "@/shared/ui/avatar";
import "./UserMenu.scss";

interface UserMenuProps {
  settingsOnly?: boolean;
  square?: boolean;
}

export const UserMenu: React.FC<UserMenuProps> = ({
  settingsOnly,
  square,
}) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { t, i18n } = useTranslation("common");
  const helpUrl = helpDestination(window.location.hostname, i18n?.resolvedLanguage);
  const { avatarUrl, displayName } =
    useUserPreferences();
  const { open: openSettings } = useSettingsDialog();

  const { isRuntime } = useContestRuntimeMode();
  const effectiveSettingsOnly = settingsOnly ?? isRuntime;

  const [isExpanded, setIsExpanded] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);


  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;

      if (isExpanded) {
        setIsExpanded(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isExpanded]);

  useEffect(() => {
    if (!isExpanded) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIsExpanded(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isExpanded]);

  const handleToggle = () => {
    if (effectiveSettingsOnly) {
      openSettings();
      return;
    }
    setIsExpanded(!isExpanded);
  };

  const handlePanelBlur = () => {
    setIsExpanded(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
    setIsExpanded(false);
  };

  const handleLogoutRequest = () => {
    setIsLogoutModalOpen(true);
    setIsExpanded(false);
  };

  const handleOpenStorybook = () => {
    setIsExpanded(false);
    window.location.assign("/dev/storybook/");
  };

  const getRoleLabel = (role: string | undefined) => {
    if (!role) return t("user.role.student");
    return t(`user.role.${role}`);
  };


  if (!user) {
    return (
      <HeaderGlobalAction
        aria-label={t("button.login")}
        onClick={() => navigate("/login")}
      >
        <Login size={20} />
      </HeaderGlobalAction>
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        data-testid="user-menu-toggle-btn"
        type="button"
        data-square={square || undefined}
        className={`user-menu-trigger ${isExpanded ? "user-menu-trigger--active" : ""}`}
        aria-label={t("header.userMenu")}
        aria-controls="user-menu-panel"
        aria-expanded={isExpanded}
        onClick={handleToggle}
      >
        <Avatar
          identity={user.id}
          name={displayName?.trim() || user.username || user.email || "User"}
          url={avatarUrl || undefined}
          size="sm"
        />
      </button>

      <HeaderPanel
        ref={panelRef}
        aria-label={t("header.userMenu")}
        expanded={isExpanded}
        onHeaderPanelFocus={handlePanelBlur}
      >
        <div
          id="user-menu-panel"
          className="user-menu-container"
          aria-hidden={!isExpanded}
          inert={!isExpanded}
        >
          {/* User Info */}
          <div className="user-menu-header">
            <Avatar
              identity={user.id}
              name={displayName?.trim() || user.username || user.email || "User"}
              url={avatarUrl || undefined}
              size="sm"
            />
            <span className="user-menu-name">
              {user.username || user.email}
            </span>
            <span className="user-menu-role">{getRoleLabel(user.role)}</span>
          </div>

          {/* Settings Link */}
          <button
            data-testid="user-menu-docs-btn"
            type="button"
            className="user-menu-link"
            onClick={() => {
              if (helpUrl) window.location.assign(helpUrl);
              else navigate("/docs");
              setIsExpanded(false);
            }}
          >
            <Book size={16} />
            {t(helpUrl ? "nav.helpCenter" : "nav.documentation")}
          </button>

          <button
            type="button"
            className="user-menu-link"
            onClick={() => {
              openSettings();
              setIsExpanded(false);
            }}
          >
            <Settings size={16} />
            {t("settings.title")}
          </button>

          {/* Admin Link */}
          {user.role === "admin" && (
            <>
              <div className="user-menu-divider" />
              <button
                data-testid="user-menu-system-btn"
                type="button"
                className="user-menu-link"
                onClick={() => {
                  navigate("/system");
                  setIsExpanded(false);
                }}
              >
                <BareMetalServer size={16} />
                {t("header.systemAdmin", "系統管理")}
              </button>
            </>
          )}

          {/* Dev Tools */}
          {import.meta.env.DEV && (
            <button
              type="button"
              className="user-menu-link"
              onClick={handleOpenStorybook}
            >
              <Code size={16} />
              Storybook
            </button>
          )}

          <button
            type="button"
            data-testid="user-menu-logout-request"
            className="user-menu-link user-menu-link--danger"
            onClick={handleLogoutRequest}
          >
            <Logout size={16} />
            {t("button.logout")}
          </button>
        </div>
      </HeaderPanel>

      {/* Logout Confirmation Modal */}
      <ConfirmDialog
        open={isLogoutModalOpen}
        testId="user-menu-logout-modal"
        confirmTestId="user-menu-logout-confirm"
        danger
        title={t("auth.logout.confirmTitle")}
        confirmLabel={t("auth.logout.confirmButton")}
        cancelLabel={t("common:button.cancel")}
        onCancel={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogout}
        body={<p data-testid="user-menu-logout-message">{t("auth.logout.confirmMessage")}</p>}
      />

    </>
  );
};

export default UserMenu;
