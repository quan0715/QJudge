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
import { Switcher, ToolbarDivider } from "@/shared/ui/kit";
import { UserMenu } from "../UserMenu";
import { AiAssistantNavButton } from "./AiAssistantNavButton";

export function TeacherWorkspaceFrame({ children }: { children: ReactNode }) {
  return <WorkspaceShell omitAppSidebar omitTopNav>{children}</WorkspaceShell>;
}

export function TeacherWorkspaceActions() {
  return <><ToolbarDivider /><AiAssistantNavButton /><UserMenu square /></>;
}

export function TeacherClassroomSwitcher({ classroomId, classroom, goTo }: {
  classroomId: string;
  classroom?: Pick<Classroom, "id" | "name" | "icon">;
  goTo?: (path: string) => void;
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
  const current = classroom ?? classrooms.find((item) => item.id === classroomId);
  usePublishPageContext(current ? { type: "classroom", label: current.name, ids: { classroom_id: classroomId } } : null);
  const choices: Array<{ id: string; label: string; current: boolean; testId?: string }> = classrooms.map((item) => ({ id: item.id, label: item.name, current: item.id === classroomId }));
  if (current && !choices.some((item) => item.current)) choices.unshift({ id: classroomId, label: current.name, current: true });
  if (user?.role === "teacher" || user?.role === "admin") {
    choices.push({ id: "create", label: t("switcher.create"), current: false, testId: "classroom-switcher-create" },
      { id: "banks", label: t("switcher.questionBanks"), current: false });
  }
  return <>
    <Switcher triggerTestId="classroom-switcher-trigger" label={current?.name ?? t("landing.title")} items={choices}
      leading={<EntityMark name={current?.name ?? ""} identity={classroomId} icon={current?.icon} size="sm" teacher />}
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
