import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { ExamStepSkeleton } from "./ExamSkeletons";
import styles from "./ExamSkeletons.module.scss";

export function ExamWorkspaceShellSkeleton({ step }: { step?: string | null }) {
  const topBar = (
    <div className={styles.shellTopBar} aria-hidden="true">
      <div className={styles.barCluster}>
        <SkeletonLine size="sm" width={92} />
        <span className={styles.barDivider} />
        <SkeletonLine size="sm" width={140} className={styles.desktopOnly} />
        <span className={`${styles.barDivider} ${styles.desktopOnly}`} />
        <SkeletonLine size="sm" width={110} className={styles.desktopOnly} />
      </div>
      <div className={styles.barCluster}>
        <SkeletonBlock width={24} height={24} />
        <SkeletonBlock width={26} height={26} shape="circle" />
      </div>
    </div>
  );

  return (
    <TeacherWorkspaceFrame>
      <AppShell topBar={topBar}>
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
