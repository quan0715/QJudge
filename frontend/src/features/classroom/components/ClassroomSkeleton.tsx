import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { WorkspaceSidebarSkeleton } from "@/features/app/components/workspace/WorkspaceSidebarSkeleton";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { ClassroomContent } from "./ClassroomContent";
import styles from "./ClassroomSkeleton.module.scss";

function ClassroomTopBarSkeleton() {
  return (
    <div className={styles.topBar} aria-hidden="true">
      <div className={styles.barLeft}>
        <SkeletonLine size="sm" width={92} />
      </div>
      <div className={styles.barRight}>
        <SkeletonBlock width={24} height={24} />
        <SkeletonBlock width={26} height={26} shape="circle" />
      </div>
    </div>
  );
}

/** One exam row, shaped like the class list's rows; a running one sits on the same light fill. */
const SkeletonRow = ({ highlight = false, wide = false }: { highlight?: boolean; wide?: boolean }) => (
  <div className={styles.listRow} data-highlight={highlight || undefined}>
    <div className={styles.rowDate}>
      <SkeletonLine size="xs" width={28} />
      <SkeletonLine size="md" width={24} />
    </div>
    <SkeletonBlock width={20} height={20} />
    <div className={styles.rowBody}>
      <SkeletonLine size="sm" width={wide ? "52%" : "38%"} />
      <SkeletonLine size="xs" width={96} />
    </div>
    <SkeletonLine size="sm" width={76} />
  </div>
);

export const ClassroomSkeleton = () => (
  <TeacherWorkspaceFrame>
    <AppShell
      sidebar={<WorkspaceSidebarSkeleton variant="classroom" />}
      sidebarBrand={<SkeletonLine size="sm" width={92} />}
      topBar={<ClassroomTopBarSkeleton />}
    >
      <ClassroomContent>
        <div aria-busy="true" aria-label="載入教室中">
          <header className={styles.mobileHeader}>
            <SkeletonBlock width={44} height={44} className={styles.mark} />
            <div className={styles.headerText}>
              <SkeletonLine size="lg" width="58%" />
              <SkeletonLine size="xs" width="76%" />
            </div>
          </header>

          <div className={styles.sectionBarSkeleton}>
            <SkeletonLine size="lg" width={72} />
          </div>

          <div className={styles.groups}>
            <section className={styles.group}>
              <SkeletonLine size="sm" width={88} />
              <div className={styles.list}>
                <SkeletonRow highlight />
              </div>
            </section>

            <section className={styles.group}>
              <SkeletonLine size="sm" width={88} />
              <div className={styles.list}>
                {[0, 1, 2, 3, 4].map((index) => (
                  <SkeletonRow key={index} wide={index % 2 === 1} />
                ))}
              </div>
            </section>
          </div>
        </div>
      </ClassroomContent>
    </AppShell>
  </TeacherWorkspaceFrame>
);
