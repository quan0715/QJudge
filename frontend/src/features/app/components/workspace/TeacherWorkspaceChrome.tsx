import { useState, type ReactNode } from "react";
import { Add, Notebook } from "@popcornt/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { Classroom } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { QJudgeChatPanel } from "@/features/chatbot/components/chat-ui/QJudgeChatPanel";
import { WorkspaceShell } from "@/features/chatbot/components/workspace/WorkspaceShell";
import { CreateClassroomModal } from "@/features/classroom/components/CreateClassroomModal";
import { sortClassroomsByRole } from "@/features/classroom/domain/classroomLanding";
import { createClassroom, getClassrooms } from "@/infrastructure/api/repositories/classroom.repository";
import { requestAiJson } from "@/infrastructure/api/aiRequest";
import { httpClient } from "@/infrastructure/api/http.client";
import { usePageContextSegments, usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { EntityMark } from "@/shared/ui/avatar";
import { AppShellMenuButton, AppShellSidePanel, FlushToolbar, Switcher, ToolbarBrand, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import { UserMenu } from "../UserMenu";
import { AiAssistantNavButton } from "./AiAssistantNavButton";
import { DOCKED_PANEL_WIDTH, useDockedPanelWidth } from "./useDockedPanelWidth";
import { CreationContext, useClassroomCreation, type Destination } from "./useClassroomCreation";
import styles from "./TeacherWorkspaceChrome.module.scss";

// Keep the draft mounted when the desktop switcher is replaced by mobile navigation.
function ClassroomCreationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [request, setRequest] = useState<{ go: Destination } | null>(null);
  return (
    <CreationContext.Provider value={(go) => setRequest({ go })}>
      {children}
      {request && (
        <CreateClassroomModal
          open
          onClose={() => setRequest(null)}
          onSubmit={async (name, description, icon) => {
            const created = await createClassroom({ name, description, icon });
            await client.invalidateQueries({ queryKey: ["teacher-classrooms", user?.id] });
            setRequest(null);
            request.go("/classrooms/" + created.id);
          }}
        />
      )}
    </CreationContext.Provider>
  );
}

/**
 * The teacher shell. On desktop the AI assistant docks as a second card beside the page's
 * AppShell; on phones WorkspaceShell keeps it as a bottom sheet.
 */
export function TeacherWorkspaceFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation("common");
  const { isMobile, right } = useWorkspace();
  const docked = !isMobile && right.isOpen;
  const [panelWidth, setPanelWidth] = useDockedPanelWidth();
  return (
    <WorkspaceShell omitAppSidebar omitTopNav omitDesktopDock>
      <AppShellSidePanel
        label={t("workspaceTopNav.aiAssistant", "小米")}
        content={docked ? <QJudgeChatPanel mode="sidebar" docked onClose={right.close} /> : null}
        width={panelWidth}
        minWidth={DOCKED_PANEL_WIDTH.min}
        maxWidth={DOCKED_PANEL_WIDTH.max}
        onResize={setPanelWidth}
      >
        <ClassroomCreationProvider>{children}</ClassroomCreationProvider>
      </AppShellSidePanel>
    </WorkspaceShell>
  );
}

/** The QJudge @Edu logo at the start of every teacher bar, linking back to the classrooms. */
export function TeacherBrand() {
  // Both variants are rendered and the page theme picks one, so the mark always matches the bar.
  return <ToolbarBrand to="/classrooms" label="QJudge @Edu">
    <img className={styles.logo} data-variant="light" src="/brand/qjudge-edu-logo-light.svg" alt="" />
    <img className={styles.logo} data-variant="dark" src="/brand/qjudge-edu-logo-dark.svg" alt="" />
  </ToolbarBrand>;
}

function AgentWorkspaceLink() {
  const { t } = useTranslation("agent");
  const { user } = useAuth();
  const { right } = useWorkspace();
  const segments = usePageContextSegments();
  const enabled = (user?.role === "teacher" || user?.role === "admin") && right.isAllowed && !right.isDisabled;
  const { data } = useQuery({
    queryKey: ["agent-access", user?.id],
    enabled,
    queryFn: () => requestAiJson<{ allowed: boolean }>(
      httpClient.get("/api/v1/ai/agent-session/access/", { suppressGlobalError: true }),
      t("workspaceLink"),
    ),
    retry: false,
    staleTime: 60_000,
  });
  if (!enabled || !data?.allowed) return null;
  const ids = Object.assign({}, ...segments.map((segment) => segment.ids));
  const params = new URLSearchParams();
  if (ids.classroom_id || ids.contest_id) params.set("workbench", "exam");
  if (ids.classroom_id) params.set("classroom", ids.classroom_id);
  if (ids.contest_id) params.set("exam", ids.contest_id);
  const label = t("workspaceLink");
  return (
    <ToolbarSegment square to={params.size ? "/agent?" + params : "/agent"} aria-label={label} title={label}>
      <Notebook size={18} aria-hidden="true" />
    </ToolbarSegment>
  );
}

export function TeacherWorkspaceActions() {
  return <><ToolbarDivider /><AgentWorkspaceLink /><AiAssistantNavButton flush /><UserMenu /></>;
}

export function StandaloneWorkspaceTopBar({
  label,
  currentSection = "classroom",
}: {
  label: string;
  currentSection?: "classroom" | "banks";
}) {
  const { t } = useTranslation("classroom");
  return (
    <FlushToolbar label={t("classroomPage.navigation", "教室導覽")}>
      <AppShellMenuButton />
      <TeacherBrand />
      <span className={styles.desktopSwitcher}>
        <ToolbarDivider />
        <TeacherClassroomSwitcher fallbackLabel={label} currentSection={currentSection} />
      </span>
      <ToolbarSpacer />
      <TeacherWorkspaceActions />
    </FlushToolbar>
  );
}

export function TeacherClassroomSwitcher({
  classroomId,
  classroom,
  fallbackLabel,
  currentSection = "classroom",
  goTo,
  teacher = true,
  compact = false,
  side = "bottom",
  align = "start",
  triggerLabel,
  onCreateStart,
  hideLeading = false,
  className,
}: {
  classroomId?: string;
  classroom?: Pick<Classroom, "id" | "name" | "icon">;
  fallbackLabel?: string;
  currentSection?: "classroom" | "banks";
  goTo?: (path: string) => void;
  teacher?: boolean;
  compact?: boolean;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "end";
  triggerLabel?: string;
  onCreateStart?: () => void;
  hideLeading?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("classroom");
  const { user } = useAuth();
  const navigate = useNavigate();
  const go = goTo ?? navigate;
  const startCreation = useClassroomCreation();
  const key = ["teacher-classrooms", user?.id];
  const { data: classrooms = [] } = useQuery({
    queryKey: key, queryFn: () => getClassrooms("mine"), select: sortClassroomsByRole, enabled: !!user,
  });
  const current = classroom ?? (classroomId ? classrooms.find((item) => item.id === classroomId) : undefined);
  usePublishPageContext(
    current && classroomId
      ? { type: "classroom", label: current.name, ids: { classroom_id: classroomId } }
      : null,
  );
  const mark = (item: Pick<Classroom, "id" | "name" | "icon">) =>
    <EntityMark name={item.name} icon={item.icon} size="sm" teacher={teacher} />;
  const currentMark = classroomId ? (
    <EntityMark name={current?.name ?? ""} icon={current?.icon} size="sm" teacher={teacher} />
  ) : undefined;
  const choices: Array<{ id: string; label: string; current?: boolean; testId?: string; leading?: ReactNode; action?: boolean }> = classrooms.map((item) => ({
    id: item.id,
    label: item.name,
    current: Boolean(classroomId && item.id === classroomId),
    leading: mark(item),
  }));
  if (current && classroomId && !choices.some((item) => item.current)) {
    choices.unshift({ id: classroomId, label: current.name, current: true, leading: mark({ ...current, id: classroomId }) });
  }
  if (user?.role === "teacher" || user?.role === "admin") {
    choices.push(
      { id: "create", label: t("switcher.create"), testId: "classroom-switcher-create", leading: <Add size={16} />, action: true },
      { id: "banks", label: t("switcher.questionBanks"), current: currentSection === "banks", leading: <Notebook size={16} />, action: true },
    );
  }
  if (!choices.length) return <span className={className}>{triggerLabel ?? fallbackLabel ?? t("landing.title")}</span>;
  return (
    <Switcher variant="subtle" triggerTestId="classroom-switcher-trigger" className={className} label={triggerLabel ?? current?.name ?? fallbackLabel ?? t("landing.title")} items={choices}
      side={side}
      align={align}
      icon={compact ? currentMark : undefined}
      leading={compact || hideLeading ? undefined : currentMark}
      onSelect={(id) => {
        if (id === "create") {
          onCreateStart?.();
          startCreation(go);
        } else go(id === "banks" ? "/question-banks" : "/classrooms/" + id);
      }} />
  );
}
