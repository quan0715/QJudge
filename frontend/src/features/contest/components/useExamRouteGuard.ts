import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import { getClassroomContestDashboardPath } from "@/features/contest/domain/contestRoutePolicy";

interface ExamRouteGuardOptions {
  contestId: string;
  active: boolean;
  recordForbiddenRouteAttempt: (path: string) => void;
}

export function useExamRouteGuard({ contestId, active, recordForbiddenRouteAttempt }: ExamRouteGuardOptions) {
  const navigate = useNavigate();
  const location = useLocation();
  const { classroomId } = useParams<{ classroomId?: string }>();
  const lastAllowedExamPathRef = useRef<string | null>(null);

  const isAllowedExamRoute = useCallback(
    (pathname: string) => {
      const normalizedPath = pathname.replace(/\/+$/, "");
      const standaloneContestPath = `/contest/${contestId}`;
      if (
        normalizedPath === standaloneContestPath ||
        normalizedPath.startsWith(`${standaloneContestPath}/`)
      ) {
        return true;
      }

      if (classroomId) {
        const classroomContestPath = getClassroomContestDashboardPath(
          classroomId,
          contestId,
        );
        return (
          normalizedPath === classroomContestPath ||
          normalizedPath.startsWith(`${classroomContestPath}/`)
        );
      }

      return false;
    },
    [classroomId, contestId],
  );

  const getExamFallbackPath = useCallback(() => {
    return (
      lastAllowedExamPathRef.current ||
      (classroomId
        ? `${getClassroomContestDashboardPath(classroomId, contestId)}/solve`
        : `/contest/${contestId}`)
    );
  }, [classroomId, contestId]);

  useEffect(() => {
    if (!active) {
      lastAllowedExamPathRef.current = null;
      return;
    }

    const currentPath = `${location.pathname}${location.search}${location.hash}`;
    if (isAllowedExamRoute(location.pathname)) {
      lastAllowedExamPathRef.current = currentPath;
      return;
    }

    recordForbiddenRouteAttempt(currentPath);

    const fallbackPath = getExamFallbackPath();
    if (fallbackPath && currentPath !== fallbackPath) {
      navigate(fallbackPath, { replace: true });
    }
  }, [
    active,
    getExamFallbackPath,
    isAllowedExamRoute,
    location.hash,
    location.pathname,
    location.search,
    navigate,
    recordForbiddenRouteAttempt,
  ]);

  useEffect(() => {
    if (!active) {
      return;
    }

    const handleDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      const targetPath = `${url.pathname}${url.search}${url.hash}`;
      if (url.origin === window.location.origin && isAllowedExamRoute(url.pathname)) {
        return;
      }

      event.preventDefault();
      recordForbiddenRouteAttempt(targetPath);
      const fallbackPath = getExamFallbackPath();
      if (fallbackPath) {
        navigate(fallbackPath, { replace: true });
      }
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [
    active,
    getExamFallbackPath,
    isAllowedExamRoute,
    navigate,
    recordForbiddenRouteAttempt,
  ]);
}
