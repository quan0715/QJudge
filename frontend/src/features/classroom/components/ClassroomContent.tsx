import type { ReactNode } from "react";
import { GridColumn, GridLayout } from "@/shared/ui/kit";
import styles from "../screens/TeacherClassroomScreen.module.scss";

/** Page gutters follow the available space after the sidebar and assistant are laid out. */
export function ClassroomContent({ children }: { children: ReactNode }) {
  return (
    <GridLayout page className={styles.page}>
      <GridColumn className={styles.content}>{children}</GridColumn>
    </GridLayout>
  );
}
