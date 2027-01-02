import type { ReactNode } from "react";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { EntityMark } from "@/shared/ui/avatar";
import { GridColumn, GridLayout, PageHeader, useAppShellDrawer, useAppShellSidebar } from "@/shared/ui/kit";
import styles from "../screens/TeacherClassroomScreen.module.scss";

/** Page gutters follow the available space after the sidebar and assistant are laid out. */
export function ClassroomContent({ children }: { children: ReactNode }) {
  return (
    <GridLayout page className={styles.page}>
      <GridColumn className={styles.content}>{children}</GridColumn>
    </GridLayout>
  );
}

/** On the desktop rail the course moves into the title row, keeping the section in view. */
export function ClassroomHeading({ classroom, title, teacher, actions }: {
  classroom: ClassroomDetail;
  title: string;
  teacher?: boolean;
  actions?: ReactNode;
}) {
  const { narrow } = useAppShellDrawer();
  const { collapsed } = useAppShellSidebar();
  if (narrow) {
    return (
      <PageHeader
        variant="classroom"
        flush
        leading={<EntityMark name={classroom.name} icon={classroom.icon} size="lg" teacher={teacher} />}
        title={classroom.name}
        actions={actions}
      />
    );
  }

  return (
    <>
      <header className={styles.sectionBar}>
        <div className={styles.titles}>
          {collapsed && (
            <>
              <h1 className={styles.course} title={classroom.name}>{classroom.name}</h1>
              <span aria-hidden="true">/</span>
            </>
          )}
          <h2 className={styles.sectionTitle}>{title}</h2>
        </div>
        {actions}
      </header>
      {collapsed && classroom.description && <p className={styles.description}>{classroom.description}</p>}
    </>
  );
}
