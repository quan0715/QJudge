import type { Classroom } from "@/core/entities/classroom.entity";

const ROLE_RANK: Record<string, number> = {
  platform_admin: 0,
  owner: 1,
  manager: 2,
  member: 3,
};

export const sortClassroomsByRole = (classrooms: Classroom[]): Classroom[] =>
  [...classrooms].sort((a, b) => {
    const ra = ROLE_RANK[a.currentUserRole ?? "member"] ?? 99;
    const rb = ROLE_RANK[b.currentUserRole ?? "member"] ?? 99;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });

export const pickLandingClassroom = (
  classrooms: Classroom[],
  rememberedId: string | null,
): Classroom | null => {
  if (rememberedId) {
    const remembered = classrooms.find((c) => c.id === rememberedId);
    if (remembered) return remembered;
  }
  return sortClassroomsByRole(classrooms)[0] ?? null;
};
