import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import styles from "./ClassroomSkeleton.module.scss";

function ClassroomTopBarSkeleton() {
  return (
    <div className={styles.topBar} aria-hidden="true">
      <div className={styles.barLeft}>
        <SkeletonLine size="sm" width={92} />
        <span className={styles.barDivider} />
        <SkeletonLine size="sm" width={140} className={styles.desktopOnly} />
        <span className={`${styles.barDivider} ${styles.desktopOnly}`} />
        <SkeletonLine size="sm" width={40} className={styles.desktopOnly} />
        <SkeletonLine size="sm" width={40} className={styles.desktopOnly} />
        <SkeletonLine size="sm" width={40} className={styles.desktopOnly} />
      </div>
      <div className={styles.barRight}>
        <SkeletonBlock width={24} height={24} />
        <SkeletonBlock width={26} height={26} shape="circle" />
      </div>
    </div>
  );
}

export const ClassroomSkeleton = () => (
  <TeacherWorkspaceFrame>
    <AppShell topBar={<ClassroomTopBarSkeleton />}>
      <div className={styles.root} aria-busy="true" aria-label="載入教室中">
        <header className={styles.header}>
          <SkeletonBlock width={44} height={44} className={styles.mark} />
          <div className={styles.headerRow}>
            <div className={styles.headerText}>
              <SkeletonLine size="lg" width="58%" />
              <SkeletonLine size="xs" width="76%" />
            </div>
            <SkeletonBlock width={104} height={32} className={styles.desktopAction} />
          </div>
        </header>

        <div className={styles.groups}>
          <section className={styles.group}>
            <SkeletonLine size="sm" width={88} />
            <div className={styles.highlightRow}>
              <div className={styles.rowDate}>
                <SkeletonLine size="xs" width={28} />
                <SkeletonLine size="md" width={24} />
              </div>
              <SkeletonBlock width={28} height={22} />
              <div className={styles.rowBody}>
                <SkeletonLine size="sm" width="42%" />
                <SkeletonLine size="xs" width="60%" />
              </div>
              <SkeletonLine size="md" width={72} />
            </div>
          </section>

          <section className={styles.group}>
            <SkeletonLine size="sm" width={88} />
            <div className={styles.list}>
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className={styles.listRow}>
                  <div className={styles.rowDate}>
                    <SkeletonLine size="xs" width={28} />
                    <SkeletonLine size="md" width={24} />
                  </div>
                  <SkeletonBlock width={28} height={22} />
                  <div className={styles.rowBody}>
                    <SkeletonLine size="sm" width={index % 2 === 0 ? "38%" : "52%"} />
                    <SkeletonLine size="xs" width={96} />
                  </div>
                  <SkeletonBlock width={76} height={24} shape="pill" />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  </TeacherWorkspaceFrame>
);
