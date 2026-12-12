import { useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "./ToastContext";

const isExamCriticalRoute = (pathname: string): boolean => {
  const classroomContestRoute = /^\/classrooms\/[^/]+\/contest\/[^/]+(?:\/|$)/;
  if (!classroomContestRoute.test(pathname)) return false;
  if (pathname.includes("/solve")) return true;
  if (pathname.includes("/exam-precheck")) return true;
  return false;
};

interface ApiErrorProviderProps {
  children: ReactNode;
}

export const ApiErrorProvider = ({ children }: ApiErrorProviderProps) => {
  const location = useLocation();
  const { showToast } = useToast();
  const lastServerToastAtRef = useRef(0);
  const SERVER_TOAST_THROTTLE_MS = 5000;

  const handleServerError = useCallback(
    (statusCode: number, message?: string) => {
      const now = Date.now();
      if (now - lastServerToastAtRef.current < SERVER_TOAST_THROTTLE_MS) {
        return; // Avoid toast storms when many requests fail simultaneously
      }
      lastServerToastAtRef.current = now;

      const isExamRoute = isExamCriticalRoute(location.pathname);
      showToast({
        kind: "error",
        title: isExamRoute ? "連線暫時異常，系統會自動重試" : `伺服器錯誤 (${statusCode})`,
        subtitle: message || (isExamRoute ? "請留在此頁面繼續作答，不需重新登入。" : "請稍後再試。"),
        timeout: isExamRoute ? 5000 : 4000,
      });
    },
    [location.pathname, showToast]
  );

  // Listen for global server error events from httpClient
  useEffect(() => {
    const handleGlobalServerError = (event: CustomEvent) => {
      const { statusCode, message } = event.detail;
      handleServerError(statusCode, message);
    };

    window.addEventListener(
      "server-error",
      handleGlobalServerError as EventListener
    );

    return () => {
      window.removeEventListener(
        "server-error",
        handleGlobalServerError as EventListener
      );
    };
  }, [handleServerError]);

  return children;
};
