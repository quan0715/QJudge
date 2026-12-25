import { Link, useLocation } from "react-router-dom";
import { Add, Notebook, UiProvider, type SwitcherItem } from "@popcornt/ui";
import { Switcher } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import type { Classroom, ClassroomScopeRole } from "@/core/entities/classroom.entity";
import { EntityMark } from "@/shared/ui/avatar";

export interface ClassroomSwitcherProps {
  label: string;
  /** Already sorted. */
  classrooms: Classroom[];
  /** Teachers and admins create classrooms and own question banks. */
  canCreate: boolean;
  onSwitch: (id: string) => void;
  onCreate: () => void;
}

const ROLE_COPY: Record<ClassroomScopeRole, [key: string, fallback: string]> = {
  owner: ["common:role.teacher", "教師"],
  manager: ["switcher.role.manager", "助教"],
  member: ["switcher.role.member", "學生"],
  platform_admin: ["switcher.role.platformAdmin", "平台管理員"],
};

/**
 * The classroom at the start of the header. The whole of it opens a panel of
 * every classroom to switch to, plus creating one and the question banks.
 */
export function ClassroomSwitcher({
  label,
  classrooms,
  canCreate,
  onSwitch,
  onCreate,
}: ClassroomSwitcherProps) {
  const { t } = useTranslation("classroom");
  const { pathname } = useLocation();
  const currentId = pathname.match(/^\/classrooms\/([^/]+)/)?.[1];
  const items: SwitcherItem[] = classrooms.map((room) => {
    const role = room.currentUserRole && ROLE_COPY[room.currentUserRole];
    return {
      id: room.id,
      label: room.name,
      current: room.id === currentId,
      description: role ? t(role[0], role[1]) : undefined,
      leading: <EntityMark name={room.name} icon={room.icon} size="sm" />,
    };
  });
  if (canCreate) {
    items.push(
      { id: "create", label: t("switcher.create", "建立教室"), action: true,
        testId: "classroom-switcher-create", leading: <Add size={16} /> },
      { id: "banks", label: t("switcher.questionBanks", "我的題庫"), href: "/question-banks",
        action: true, current: pathname.startsWith("/question-banks"), leading: <Notebook size={16} /> },
    );
  }
  if (!items.length) return <span>{label}</span>;
  return (
    <UiProvider linkComponent={Link}>
      <Switcher key={pathname} triggerTestId="classroom-switcher-trigger" variant="subtle"
        label={label} items={items} onSelect={(id) => id === "create" ? onCreate() : onSwitch(id)} />
    </UiProvider>
  );
}
