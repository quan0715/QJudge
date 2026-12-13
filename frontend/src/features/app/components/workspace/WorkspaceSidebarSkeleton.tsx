import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import styles from "./WorkspaceSidebarSkeleton.module.scss";

export function WorkspaceSidebarSkeleton({ variant }: { variant: "classroom" | "exam" }) {
  const exam = variant === "exam";
  const navigation = exam ? ["34%", "42%", "34%", "34%"] : ["36%", "36%", "36%", "48%"];
  const tools = exam ? ["38%", "38%", "34%"] : ["34%", "42%"];

  return (
    <div className={styles.sidebar} data-variant={variant} aria-hidden="true">
      <div className={styles.cover}>
        {exam ? (
          <>
            <SkeletonLine size="xs" width={112} />
            <SkeletonLine size="lg" width="80%" />
            <SkeletonBlock width={68} height={20} />
            <SkeletonLine size="xs" width={64} />
          </>
        ) : (
          <>
            <div className={styles.coverTop}>
              <SkeletonBlock width={32} height={32} className={styles.mark} />
              <SkeletonLine size="xs" width={68} />
            </div>
            <SkeletonLine size="lg" width="84%" />
          </>
        )}
        <SkeletonBlock width="100%" height={44} className={styles.cta} />
      </div>

      <div className={styles.navigation}>
        {navigation.map((width, index) => (
          <div key={index} className={styles.navRow}>
            <SkeletonBlock width={16} height={16} />
            <SkeletonLine size="sm" width={width} />
          </div>
        ))}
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
