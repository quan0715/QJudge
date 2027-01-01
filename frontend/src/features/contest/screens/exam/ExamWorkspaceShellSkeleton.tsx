import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { WorkspaceSidebarSkeleton, WorkspaceHeadingSkeleton } from "@/features/app/components/workspace/WorkspaceSidebarSkeleton";
import { AppShell, SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { ExamStepSkeleton } from "./ExamSkeletons";
import styles from "./ExamSkeletons.module.scss";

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
        sidebar={<WorkspaceSidebarSkeleton variant="exam" />}
        sidebarBrand={<WorkspaceHeadingSkeleton />}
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
