export type ClassroomAdminPanelId =
  | "exams"
  | "announcements"
  | "members"
  | "gradebook"
  | "settings";

export const CLASSROOM_PANEL_ALIASES: Record<string, ClassroomAdminPanelId> = {
  overview: "exams",
  contests: "exams",
  schedule: "exams",
  announcement: "announcements",
  contest: "exams",
  member: "members",
};

const STUDENT_CLASSROOM_PANELS: ClassroomAdminPanelId[] = [
  "exams",
  "announcements",
  "members",
];

const TEACHER_CLASSROOM_PANELS: ClassroomAdminPanelId[] = [
  "exams",
  "announcements",
  "members",
  "gradebook",
  "settings",
];

export function getClassroomPanels(isPrivileged: boolean): ClassroomAdminPanelId[] {
  return isPrivileged ? [...TEACHER_CLASSROOM_PANELS] : [...STUDENT_CLASSROOM_PANELS];
}
