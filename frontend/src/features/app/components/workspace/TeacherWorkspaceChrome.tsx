import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { Classroom } from "@/core/entities/classroom.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { WorkspaceShell } from "@/features/chatbot/components/workspace/WorkspaceShell";
import { CreateClassroomModal } from "@/features/classroom/components/CreateClassroomModal";
import { sortClassroomsByRole } from "@/features/classroom/domain/classroomLanding";
import { createClassroom, getClassrooms } from "@/infrastructure/api/repositories/classroom.repository";
import { usePublishPageContext } from "@/shared/contexts/PageContextProvider";
import { EntityMark } from "@/shared/ui/avatar";
import { FlushToolbar, Switcher, ToolbarBrand, ToolbarDivider, ToolbarSpacer } from "@/shared/ui/kit";
import { UserMenu } from "../UserMenu";
import { AiAssistantNavButton } from "./AiAssistantNavButton";

export function TeacherWorkspaceFrame({ children }: { children: ReactNode }) {
  return <WorkspaceShell omitAppSidebar omitTopNav>{children}</WorkspaceShell>;
}

export function TeacherWorkspaceActions() {
  return <><ToolbarDivider /><AiAssistantNavButton /><UserMenu square /></>;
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
      <ToolbarBrand>QJudge@Edu</ToolbarBrand>
      <ToolbarDivider />
      <TeacherClassroomSwitcher fallbackLabel={label} currentSection={currentSection} />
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
}: {
  classroomId?: string;
  classroom?: Pick<Classroom, "id" | "name" | "icon">;
  fallbackLabel?: string;
  currentSection?: "classroom" | "banks";
  goTo?: (path: string) => void;
  teacher?: boolean;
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
  const choices: Array<{ id: string; label: string; current: boolean; testId?: string }> = classrooms.map((item) => ({
    id: item.id,
    label: item.name,
    current: Boolean(classroomId && item.id === classroomId),
  }));
  if (current && classroomId && !choices.some((item) => item.current)) {
    choices.unshift({ id: classroomId, label: current.name, current: true });
  }
  if (user?.role === "teacher" || user?.role === "admin") {
    choices.push(
      { id: "create", label: t("switcher.create"), current: false, testId: "classroom-switcher-create" },
      { id: "banks", label: t("switcher.questionBanks"), current: currentSection === "banks" },
    );
  }
  return <>
    <Switcher triggerTestId="classroom-switcher-trigger" label={current?.name ?? fallbackLabel ?? t("landing.title")} items={choices}
      leading={classroomId ? <EntityMark name={current?.name ?? ""} identity={classroomId} icon={current?.icon} size="sm" teacher={teacher} /> : undefined}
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
