import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import styles from "./ClassroomSkeleton.module.scss";

function ClassroomSidebarSkeleton() {
  return (
    <div className={styles.sidebar} aria-hidden="true">
      <div className={styles.coverSkeleton}>
        <div className={styles.coverTopSkeleton}>
          <SkeletonBlock width={32} height={32} className={styles.mark} />
          <SkeletonLine size="xs" width={68} />
        </div>
        <SkeletonLine size="lg" width="84%" />
        <SkeletonBlock width="100%" height={44} className={styles.flushCtaSkeleton} />
      </div>

      <div className={styles.navSkeleton}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={styles.navRow}>
            <SkeletonBlock width={16} height={16} />
            <SkeletonLine size="sm" width={index === 3 ? "48%" : "36%"} />
          </div>
        ))}
      </div>

      <div className={styles.toolsSkeleton}>
        <div className={styles.toolRow}>
          <SkeletonBlock width={16} height={16} />
          <SkeletonLine size="xs" width="34%" />
        </div>
        <div className={styles.toolRow}>
          <SkeletonBlock width={16} height={16} />
          <SkeletonLine size="xs" width="42%" />
        </div>
      </div>

      <div className={styles.accountSkeleton}>
        <SkeletonBlock width={28} height={28} shape="circle" />
        <div className={styles.accountText}>
          <SkeletonLine size="xs" width="52%" />
          <SkeletonLine size="xs" width="32%" />
        </div>
      </div>
    </div>
  );
}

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

export const ClassroomSkeleton = () => (
  <TeacherWorkspaceFrame>
    <AppShell
      sidebar={<ClassroomSidebarSkeleton />}
      sidebarBrand={<SkeletonLine size="sm" width={92} />}
      topBar={<ClassroomTopBarSkeleton />}
    >
      <div className={styles.root} aria-busy="true" aria-label="載入教室中">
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
            <div className={styles.focusCardSkeleton}>
              <div className={styles.focusSkeletonMain}>
                <div className={styles.focusSkeletonEyebrow}>
                  <SkeletonBlock width={22} height={18} />
                  <SkeletonLine size="xs" width={64} />
                </div>
                <SkeletonLine size="lg" width="44%" />
                <SkeletonLine size="xs" width={148} />
              </div>
              <div className={styles.focusSkeletonAside}>
                <SkeletonLine size="md" width={88} />
                <SkeletonBlock width={120} height={4} />
              </div>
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
