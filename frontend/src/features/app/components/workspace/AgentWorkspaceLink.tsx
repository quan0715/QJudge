import { Notebook } from "@popcornt/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useMatch } from "react-router-dom";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { requestAiJson } from "@/infrastructure/api/aiRequest";
import { httpClient } from "@/infrastructure/api/http.client";
import { ToolbarSegment } from "@/shared/ui/kit";

type Props = {
  classroomId?: string;
  examId?: string;
  row?: { className: string; compact?: boolean; trailing?: ReactNode };
  closeDrawer?: () => void;
  /** Exam navigation flushes pending edits before leaving the editor. */
  goTo?: (path: string) => void;
};

export function AgentWorkspaceLink(props: Props) {
  const { right } = useWorkspace();
  // Full-page chat disables its own side panel, but still offers workspace navigation.
  const chat = useMatch("/chat");
  if (!right.isAllowed || (right.isDisabled && !chat)) return null;
  return <AuthorizedLink {...props} />;
}

function AuthorizedLink({ classroomId, examId, row, closeDrawer, goTo }: Props) {
  const { t } = useTranslation("agent");
  const { user } = useAuth();
  const enabled = user?.role === "teacher" || user?.role === "admin";
  const label = t("workspaceLink", "小米工作台");
  const { data, isError } = useQuery({
    queryKey: ["agent-access", user?.id],
    enabled,
    queryFn: () => requestAiJson<{ allowed: boolean }>(
      httpClient.get("/api/v1/ai/agent-session/access/", { suppressGlobalError: true }),
      label,
    ),
    retry: false,
    staleTime: 60_000,
  });
  if (!enabled || isError || !data?.allowed) return null;

  const params = new URLSearchParams();
  if (classroomId || examId) params.set("workbench", "exam");
  if (classroomId) params.set("classroom", classroomId);
  if (examId) params.set("exam", examId);
  // On a phone, open the conversation with the exam ready behind it.
  const to = params.size ? "/agent?" + params + (closeDrawer ? "#conversation" : "") : "/agent";
  if (!row) {
    return (
      <ToolbarSegment square to={to} aria-label={label} title={label}>
        <Notebook size={18} aria-hidden="true" />
      </ToolbarSegment>
    );
  }

  return (
    <Link
      className={row.className}
      to={to}
      aria-label={label}
      title={row.compact ? label : undefined}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (goTo) {
          event.preventDefault();
          goTo(to);
        } else {
          closeDrawer?.();
        }
      }}
    >
      <Notebook size={16} aria-hidden="true" />
      {!row.compact && <span>{label}</span>}
      {!row.compact && row.trailing}
    </Link>
  );
}
