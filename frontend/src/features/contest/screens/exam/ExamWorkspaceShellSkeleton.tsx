import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { ExamStepSkeleton } from "./ExamSkeletons";
import styles from "./ExamSkeletons.module.scss";

function ExamSidebarSkeleton() {
  return (
    <div className={styles.sidebarSkeleton} aria-hidden="true">
      <div className={styles.coverSkeleton}>
        <SkeletonLine size="xs" width={112} />
        <SkeletonLine size="lg" width="80%" />
        <SkeletonBlock width={68} height={20} />
        <SkeletonLine size="xs" width={64} />
        <SkeletonBlock width="100%" height={44} className={styles.flushCtaSkeleton} />
      </div>

      <div className={styles.navSkeleton}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={styles.navRow}>
            <SkeletonBlock width={16} height={16} />
            <SkeletonLine size="sm" width={index === 1 ? "42%" : "34%"} />
          </div>
        ))}
      </div>

      <div className={styles.toolsSkeleton}>
        <div className={styles.toolRowSkeleton}>
          <SkeletonBlock width={16} height={16} />
          <SkeletonLine size="xs" width="38%" />
        </div>
        <div className={styles.toolRowSkeleton}>
          <SkeletonBlock width={16} height={16} />
          <SkeletonLine size="xs" width="38%" />
        </div>
        <div className={styles.toolRowSkeleton}>
          <SkeletonBlock width={16} height={16} />
          <SkeletonLine size="xs" width="34%" />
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

export function ExamWorkspaceShellSkeleton({ step }: { step?: string | null }) {
  const topBar = (
    <div className={styles.shellTopBar} aria-hidden="true">
      <span className={styles.barSpacer} />
      <div className={styles.barCluster}>
        <SkeletonLine size="xs" width={56} className={styles.desktopOnly} />
        <span className={`${styles.barDivider} ${styles.desktopOnly}`} />
        <SkeletonLine size="xs" width={56} className={styles.desktopOnly} />
        <SkeletonBlock width={24} height={24} />
        <SkeletonBlock width={26} height={26} shape="circle" />
      </div>
    </div>
  );

  return (
    <TeacherWorkspaceFrame>
      <AppShell
        sidebar={<ExamSidebarSkeleton />}
        sidebarBrand={<SkeletonLine size="sm" width={92} />}
        topBar={topBar}
      >
        <div className={styles.shellContent}>
          {step && (
            <div className={styles.stepHeader} aria-hidden="true">
              <div className={styles.stepLead}>
                <SkeletonLine size="md" width={160} />
                <SkeletonLine size="xs" width={56} />
              </div>
              <div className={styles.stepTabs}>
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className={styles.stepTab}>
                    <SkeletonBlock width={32} height={24} />
                    <SkeletonLine size="xs" width={32} />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className={styles.stepBody}>
            <ExamStepSkeleton step={step} />
          </div>
        </div>
      </AppShell>
    </TeacherWorkspaceFrame>
  );
}
