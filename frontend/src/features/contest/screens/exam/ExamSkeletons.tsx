import type { ContestType } from "@/core/entities/contest.entity";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import styles from "./ExamSkeletons.module.scss";

export type SplitSkeletonVariant = "prepare" | "proctor" | "grade" | "results";

function toSplitVariant(step?: string | null): SplitSkeletonVariant | null {
  if (step === "publish" || step === "compose") return "prepare";
  if (step === "proctor") return "proctor";
  if (step === "grade") return "grade";
  if (step === "results") return "results";
  return null;
}

export function OverviewSkeleton({ contestType = "paper_exam" }: { contestType?: ContestType }) {
  const isPaper = contestType === "paper_exam";
  return (
    <div className={styles.page} aria-busy="true" aria-label="載入考試總覽中">
      <div className={styles.overviewGrid}>
        <div className={styles.overviewSettings}>
          <div className={styles.overviewNameRow}>
            <SkeletonLine size="lg" width="52%" />
            <SkeletonBlock width={44} height={34} />
          </div>
          <div className={styles.overviewFacts}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} className={styles.factCell}>
                <SkeletonLine size="xs" width={40} />
                <SkeletonLine size="sm" width="72%" />
              </div>
            ))}
            <div className={styles.factCellWide}>
              <SkeletonLine size="xs" width={48} />
              <SkeletonLine size="sm" width="44%" />
            </div>
          </div>
        </div>

        <div className={styles.overviewEntries}>
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className={styles.overviewEntryTile}>
              <SkeletonBlock width={44} height={32} />
              <div className={styles.entryTileFoot}>
                <SkeletonLine size="md" width={52} />
                <SkeletonLine size="xs" width={84} />
              </div>
            </div>
          ))}
        </div>

        <div className={styles.overviewCell} data-span={isPaper ? undefined : 2}>
          <SkeletonLine size="xs" width={64} />
          <div className={styles.ringRow}>
            <SkeletonBlock width={96} height={96} shape="circle" />
            <div className={styles.ringLegend}>
              <SkeletonLine size="xs" width={88} />
              <SkeletonLine size="xs" width={88} />
              <SkeletonLine size="xs" width={88} />
            </div>
          </div>
        </div>

        {isPaper && (
          <div className={styles.overviewCell}>
            <SkeletonLine size="xs" width={64} />
            <div className={styles.ringRow}>
              <SkeletonBlock width={96} height={96} shape="circle" />
              <div className={styles.ringLegend}>
                <SkeletonLine size="xs" width={92} />
                <SkeletonLine size="xs" width={76} />
              </div>
            </div>
          </div>
        )}

        <div className={styles.overviewCell}>
          <SkeletonLine size="xs" width={56} />
          <SkeletonLine size="lg" width={72} />
          <SkeletonBlock width="100%" height={4} shape="pill" />
          <SkeletonLine size="xs" width={52} />
        </div>

        <div className={styles.overviewCell}>
          <SkeletonLine size="xs" width={76} />
          <SkeletonLine size="lg" width={48} />
        </div>

        <div className={styles.overviewCell} data-span={2}>
          <SkeletonLine size="xs" width={64} />
          <SkeletonLine size="lg" width={132} />
          <SkeletonLine size="xs" width="54%" />
          <div className={styles.histogramRow}>
            {[24, 40, 62, 84, 96, 72, 54, 38].map((pct, index) => (
              <div key={index} className={styles.histogramBar}>
                <SkeletonBlock width={6} height={`${pct}%`} shape="pill" />
              </div>
            ))}
          </div>
        </div>

        <div className={styles.overviewCell} data-span={2}>
          <SkeletonLine size="xs" width={64} />
          <div className={styles.stacksList}>
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className={styles.stackItem}>
                <SkeletonLine size="xs" width={20} />
                <SkeletonBlock width="100%" height={6} shape="pill" />
                <SkeletonLine size="xs" width={36} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SplitDashboardSkeleton({ variant }: { variant: SplitSkeletonVariant }) {
  return (
    <div className={styles.page} aria-busy="true" aria-label="載入儀表板中">
      <div className={styles.splitGrid}>
        <div className={styles.splitLeft}>
          {variant === "prepare" && (
            <div className={styles.prepareCards}>
              <div className={styles.prepareCard}>
                <SkeletonLine size="xs" width={72} />
                <div className={styles.prepareTicketRow}>
                  <div className={styles.prepareTicketSide}>
                    <SkeletonLine size="lg" width={76} />
                    <SkeletonLine size="xs" width={92} />
                  </div>
                  <SkeletonLine size="xs" width={56} />
                  <div className={styles.prepareTicketSide}>
                    <SkeletonLine size="lg" width={76} />
                    <SkeletonLine size="xs" width={92} />
                  </div>
                </div>
              </div>
              <div className={styles.prepareTileGrid}>
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className={styles.prepareTile}>
                    <SkeletonLine size="xs" width={48} />
                    <SkeletonLine size="sm" width="68%" />
                  </div>
                ))}
              </div>
              <div className={styles.prepareCard}>
                <SkeletonLine size="xs" width={72} />
                <SkeletonLine size="sm" width="88%" />
                <SkeletonLine size="sm" width="76%" />
              </div>
            </div>
          )}

          {variant === "proctor" && (
            <div className={styles.summaryBody}>
              <div className={styles.summaryTop}>
                <SkeletonLine size="xs" width={88} />
                <SkeletonLine size="xs" width={64} />
              </div>
              <SkeletonBlock width="100%" height={8} shape="pill" />
              <div className={styles.meterList}>
                {[0, 1, 2, 3, 4].map((index) => (
                  <div key={index} className={styles.meterRow}>
                    <SkeletonLine size="xs" width={72} />
                    <SkeletonBlock width="100%" height={6} shape="pill" />
                    <SkeletonLine size="xs" width={48} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {variant === "grade" && (
            <div className={styles.summaryBody}>
              <SkeletonLine size="xs" width={88} />
              <div className={styles.donutSkeleton}>
                <SkeletonBlock width={156} height={156} shape="circle" />
                <div className={styles.donutLegend}>
                  {[0, 1, 2, 3].map((index) => (
                    <div key={index} className={styles.donutLegendRow}>
                      <SkeletonLine size="xs" width={80} />
                      <SkeletonLine size="xs" width={40} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {variant === "results" && (
            <div className={styles.summaryBody}>
              <SkeletonLine size="xs" width={64} />
              <div className={styles.bandList}>
                {[42, 58, 78, 92, 68, 44, 28, 18].map((pct, index) => (
                  <div key={index} className={styles.bandRow}>
                    <SkeletonLine size="xs" width={44} />
                    <SkeletonBlock width={`${pct}%`} height={8} shape="pill" />
                    <SkeletonLine size="xs" width={32} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={styles.splitHero}>
          <div className={styles.heroBody}>
            <div className={styles.heroTop}>
              <SkeletonLine size="xs" width={72} />
              <SkeletonBlock width={64} height={48} />
            </div>
            <div className={styles.heroMetric}>
              <SkeletonLine size="xl" width={128} />
              <SkeletonLine size="xs" width="52%" />
            </div>
          </div>
          <div className={styles.heroActions}>
            <div className={styles.heroActionCell}>
              <SkeletonLine size="sm" width={96} />
            </div>
            {variant !== "results" && (
              <div className={styles.heroActionCell}>
                <SkeletonLine size="sm" width={96} />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={styles.bottomPanel}>
        <div className={styles.bottomPanelHead}>
          <SkeletonLine size="sm" width={104} />
          <SkeletonLine size="sm" width={88} />
        </div>
        {variant === "grade" || variant === "prepare" ? (
          <div className={styles.cardGrid}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} className={styles.cardCell}>
                <div className={styles.cardTop}>
                  <SkeletonLine size="xs" width={72} />
                  <SkeletonLine size="xs" width={48} />
                </div>
                <SkeletonLine size="sm" width="88%" />
                <SkeletonBlock width="100%" height={3} shape="pill" />
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.tableList}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} className={styles.tableRow}>
                <SkeletonLine size="sm" width="22%" />
                <SkeletonLine size="sm" width="38%" />
                <SkeletonLine size="sm" width="14%" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ExamStepSkeleton({
  step,
  contestType = "paper_exam",
}: {
  step?: string | null;
  contestType?: ContestType;
}) {
  const splitVariant = toSplitVariant(step);
  if (splitVariant) {
    return <SplitDashboardSkeleton variant={splitVariant} />;
  }
  return <OverviewSkeleton contestType={contestType} />;
}
