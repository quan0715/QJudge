import { useNavigate, useLocation } from "react-router-dom";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { ServerError } from "../components/ServerError";

interface ServerErrorState {
  statusCode?: number;
  retryPath?: string;
}

/**
 * 500 Server Error Screen
 * Displayed when server is unavailable or returns 5xx errors
 */
const ServerErrorScreen = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();

  // Get error details from navigation state
  const state = location.state as ServerErrorState | null;
  const code = state?.statusCode;
  const statusCode = typeof code === "number" && Number.isInteger(code) &&
    (code === 0 || (code >= 400 && code < 600)) ? code : 500;
  const path = state?.retryPath;
  // Only return to internal pages. Never replay a failed mutation or reload /error.
  const localPath = typeof path === "string" && /^\/(?![\\/])/.test(path)
    && !/^\/error(?:[/?#]|$)/i.test(path) && !path.includes("\\") ? path : undefined;
  const retry = localPath
    ? () => navigate(localPath, { replace: true })
    : window.history.state?.idx > 0 ? () => navigate(-1) : undefined;

  return (
    <ServerError
      theme={theme}
      statusCode={statusCode}
      onRetry={retry}
      onHome={() => navigate("/classrooms", { replace: true })}
    />
  );
};

export default ServerErrorScreen;
