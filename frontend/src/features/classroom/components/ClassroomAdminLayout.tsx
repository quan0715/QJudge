import { type ReactNode } from "react";
import styles from "./ClassroomAdminLayout.module.scss";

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

interface ClassroomAdminLayoutProps {
  children: ReactNode;
}

const ClassroomAdminLayout = ({ children }: ClassroomAdminLayoutProps) => (
  <div className={styles.shell}>
    <main className={styles.content}>{children}</main>
  </div>
);

export default ClassroomAdminLayout;
