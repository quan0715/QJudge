import { useState, type ReactNode } from "react";
import { Add, Catalog } from "@carbon/icons-react";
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
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { EntityMark } from "@/shared/ui/avatar";
import { AppShellMenuButton, AppShellSidePanel, FlushToolbar, Switcher, ToolbarBrand, ToolbarDivider, ToolbarSpacer } from "@/shared/ui/kit";
import { useWorkspace } from "@/features/app/contexts/WorkspaceContext";
import { UserMenu } from "../UserMenu";
import { AiAssistantNavButton } from "./AiAssistantNavButton";
import { DOCKED_PANEL_WIDTH, useDockedPanelWidth } from "./useDockedPanelWidth";
import styles from "./TeacherWorkspaceChrome.module.scss";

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
        label={t("workspaceTopNav.aiAssistant", "AI 助教")}
        content={docked ? <QJudgeChatPanel mode="sidebar" docked onClose={right.close} /> : null}
        width={panelWidth}
        minWidth={DOCKED_PANEL_WIDTH.min}
        maxWidth={DOCKED_PANEL_WIDTH.max}
        onResize={setPanelWidth}
      >
        {children}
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

export function TeacherWorkspaceActions() {
  return <><ToolbarDivider /><AiAssistantNavButton flush /><UserMenu square /></>;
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
  hideLeading?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("classroom");
  const { user } = useAuth();
  const navigate = useNavigate();
  const go = goTo ?? navigate;
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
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
    <EntityMark name={item.name} identity={item.id} icon={item.icon} size="sm" teacher={teacher} />;
  const currentMark = classroomId ? (
    <EntityMark name={current?.name ?? ""} identity={classroomId} icon={current?.icon} size="sm" teacher={teacher} />
  ) : undefined;
  const choices: Array<{ id: string; label: string; current: boolean; testId?: string; leading?: ReactNode; action?: boolean }> = classrooms.map((item) => ({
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
      { id: "create", label: t("switcher.create"), current: false, testId: "classroom-switcher-create", leading: <Add size={16} />, action: true },
      { id: "banks", label: t("switcher.questionBanks"), current: currentSection === "banks", leading: <Catalog size={16} />, action: true },
    );
  }
  return <>
    <Switcher triggerTestId="classroom-switcher-trigger" className={className} label={triggerLabel ?? current?.name ?? fallbackLabel ?? t("landing.title")} items={choices}
      side={side}
      align={align}
      icon={compact ? currentMark : undefined}
      leading={compact || hideLeading ? undefined : currentMark}
      onSelect={(id) => {
        if (id === "create") setCreating(true);
        else go(id === "banks" ? "/question-banks" : "/classrooms/" + id);
      }} />
    {creating && <CreateClassroomModal open onClose={() => setCreating(false)} onSubmit={async (name, description) => {
      const result = await createClassroom({ name, description });
      await client.invalidateQueries({ queryKey: key });
      setCreating(false);
      go("/classrooms/" + result.id);
    }} />}
  </>;
}
