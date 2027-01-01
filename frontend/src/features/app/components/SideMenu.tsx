import { useCallback, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Chat as ChatIcon } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useCopilotSessions } from "@copilot";
import { useToast } from "@/shared/contexts/ToastContext";
import { ChatHistoryPanel } from "@/features/chatbot/components/chat-ui/ChatHistoryPanel";
import { AgentWorkspaceLink } from "./workspace/AgentWorkspaceLink";
import "./SideMenu.scss";

interface SideMenuProps {
  compact?: boolean;
}

export const SideMenu: React.FC<SideMenuProps> = ({
  compact = false,
}) => {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isTeacherOrAdmin = user?.role === "teacher" || user?.role === "admin";

  const {
    sessions,
    activeSession,
    startNew: startNewSession,
    select: selectSession,
    rename: renameSession,
    remove: removeSession,
    refresh: refreshSessions,
  } = useCopilotSessions();

  const isChatRoute = location.pathname === "/chat" || location.pathname.startsWith("/chat/");
  const currentSessionId = activeSession.id;

  useEffect(() => {
    if (isChatRoute && isTeacherOrAdmin) {
      void refreshSessions();
    }
  }, [isChatRoute, isTeacherOrAdmin, refreshSessions]);

  const goToChatSession = useCallback(
    (id: string, options?: { replace?: boolean }) => {
      const search = new URLSearchParams();
      search.set("ai_session_id", id);
      navigate(
        { pathname: "/chat", search: `?${search.toString()}` },
        { replace: options?.replace ?? false },
      );
    },
    [navigate],
  );

  const handleNewTask = useCallback(() => {
    startNewSession();
    navigate("/chat");
  }, [navigate, startNewSession]);

  const handleSelectSession = useCallback((id: string) => {
    void selectSession(id);
    goToChatSession(id);
  }, [selectSession, goToChatSession]);

  const handleDeleteSession = useCallback(async (id: string) => {
    try {
      const result = await removeSession(id);
      if (!result.ok) {
        showToast({ kind: "error", title: t("message.deleteFailed"), subtitle: result.error.message });
        return;
      }
      if (id === currentSessionId) {
        if (result.activeSessionId) {
          goToChatSession(result.activeSessionId, { replace: true });
        } else {
          navigate("/chat", { replace: true });
        }
      }
    } catch {
      showToast({ kind: "error", title: t("message.deleteFailed") });
    }
  }, [removeSession, currentSessionId, goToChatSession, navigate, showToast, t]);

  const handleRenameSession = useCallback(async (id: string, title: string) => {
    try {
      const result = await renameSession(id, title);
      if (!result.ok) return;
    } catch {
      // silently ignore
    }
  }, [renameSession]);

  return (
    <nav
      className={[
        "side-menu",
        compact ? "side-menu--mini" : "",
      ].filter(Boolean).join(" ")}
      aria-label={t("header.sideNav", "Side navigation")}
    >
      {isTeacherOrAdmin && (
        <div className="side-menu__section">
          <button
            type="button"
            title={t("nav.chat", "Chat")}
            aria-label={t("nav.chat", "Chat")}
            className={`side-menu__link${isChatRoute ? " side-menu__link--active" : ""}`}
            onClick={() => navigate("/chat")}
          >
            <ChatIcon size={16} />
            <span>{t("nav.chat", "Chat")}</span>
          </button>
          <AgentWorkspaceLink row={{ className: "side-menu__link", compact }} />
        </div>
      )}
      {isChatRoute && isTeacherOrAdmin && (
        <div className="side-menu__chat-panel">
          <ChatHistoryPanel
            sessions={sessions}
            currentSessionId={currentSessionId}
            onSelectSession={handleSelectSession}
            onDeleteSession={handleDeleteSession}
            onRenameSession={handleRenameSession}
            onNewTask={handleNewTask}
          />
        </div>
      )}
    </nav>
  );
};

export default SideMenu;
