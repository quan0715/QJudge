import { SidebarSkeleton, SkeletonBlock, SkeletonLine, useAppShellSidebar } from "@/shared/ui/kit";
import styles from "./WorkspaceSidebarSkeleton.module.scss";

export function WorkspaceHeadingSkeleton() {
  return (
    <div className={styles.heading} aria-hidden="true">
      <SkeletonBlock width={20} height={20} />
      <SkeletonLine size="sm" width="60%" />
    </div>
  );
}

export function WorkspaceSidebarSkeleton({ variant }: { variant: "classroom" | "exam" }) {
  const { collapsed } = useAppShellSidebar();
  const exam = variant === "exam";
  if (collapsed) {
    return (
      <div className={styles.rail} aria-hidden="true">
        <SkeletonBlock width={20} height={20} />
        <SidebarSkeleton rows={exam ? ["parent", "parent", "parent"] : 4} />
        <SkeletonBlock width={28} height={28} shape="circle" />
      </div>
    );
  }
  const tools = exam ? ["38%", "38%", "34%"] : ["34%", "42%"];

  return (
    <div className={styles.sidebar} data-variant={variant} aria-hidden="true">
      {exam && (
        <div className={styles.cover}>
          <SkeletonLine size="lg" width="80%" />
          <div className={styles.navRow}>
            <SkeletonBlock width={16} height={16} />
            <SkeletonLine size="xs" width={88} />
          </div>
        </div>
      )}

      <div className={styles.navigation}>
        <SidebarSkeleton rows={exam ? ["parent", "parent", "parent"] : ["parent", "parent", "parent", "parent"]} />
      </div>

      <div className={styles.tools}>
        {tools.map((width, index) => (
          <div key={index} className={styles.toolRow}>
            <SkeletonBlock width={16} height={16} />
            <SkeletonLine size="xs" width={width} />
          </div>
        ))}
      </div>

      <div className={styles.account}>
        <SkeletonBlock width={28} height={28} shape="circle" />
        <div className={styles.accountText}>
          <SkeletonLine size="xs" width="52%" />
          <SkeletonLine size="xs" width="32%" />
        </div>
      </div>
    </div>
  );
}
