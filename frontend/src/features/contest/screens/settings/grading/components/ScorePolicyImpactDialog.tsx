import { Meter } from "@popcornt/ui";
import { Button, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import type { ExamQuestionScorePolicy } from "@/core/entities/contest.entity";
import type { ScoreImpactResult } from "../scorePolicyImpact.utils";
import styles from "./ScorePolicyImpactDialog.module.scss";

const POLICY_LABEL: Record<ExamQuestionScorePolicy, string> = {
  normal: "正常計分",
  full_marks: "送分",
  excluded: "不計分",
  redistribute: "重新分配",
};

interface ScorePolicyImpactDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onBackToTargetSelection?: () => void;
  newPolicy: ExamQuestionScorePolicy;
  /** null = loading / data not available */
  impactResult: ScoreImpactResult | null;
  /** Whether the API call is in-flight */
  submitting?: boolean;
}

export default function ScorePolicyImpactDialog({
  open,
  onClose,
  onConfirm,
  onBackToTargetSelection,
  newPolicy,
  impactResult,
  submitting,
}: ScorePolicyImpactDialogProps) {
  const { t } = useTranslation("contest");
  const isDanger = newPolicy === "excluded";
  const hasData = impactResult && impactResult.beforeScores.length > 0;

  // Align both series by score range. The longest bar has the same count on either side.
  const before = new Map(impactResult?.beforeDistribution.map(({ rangeLabel, count }) => [rangeLabel, count]));
  const after = new Map(impactResult?.afterDistribution.map(({ rangeLabel, count }) => [rangeLabel, count]));
  const ranges = [...new Set([...before.keys(), ...after.keys()])].sort((a, b) => parseFloat(a) - parseFloat(b));
  const peak = Math.max(1, ...before.values(), ...after.values());
  const columns = [
    { title: t("grading.scorePolicy.impact.before", "調整前"), counts: before, avg: impactResult?.beforeAvg, max: impactResult?.beforeMax },
    { title: t("grading.scorePolicy.impact.after", "調整後"), counts: after, avg: impactResult?.afterAvg, max: impactResult?.afterMax },
  ];

  return (
    <Dialog open={open} onClose={onClose} size="lg">
      <DialogBar>
        <DialogTitle>{`${t("grading.scorePolicy.impact.heading", "調整配分政策")}：${t(`grading.scorePolicy.impact.policy.${newPolicy}`, POLICY_LABEL[newPolicy])}`}</DialogTitle>
        <DialogClose label={t("grading.scorePolicy.impact.cancel", "取消")} />
      </DialogBar>
      <DialogBody>
        <p className={styles.description}>
          {t("grading.scorePolicy.impact.description", "以下顯示套用後全班成績分佈的預估變化，確認後才會正式儲存。")}
        </p>

        {impactResult === null ? (
          <p role="status" className={styles.noData}>{t("grading.loading")}</p>
        ) : !hasData ? (
          <p className={styles.noData}>{t("grading.scorePolicy.impact.noData", "尚無學生作答資料，仍可繼續調整")}</p>
        ) : (
          <div className={styles.grid}>
            {columns.map(({ title, counts, avg, max }) => (
              <section key={title} aria-label={title} className={styles.column}>
                <h3 className={styles.columnLabel}>
                  {title}
                  <span>{t("grading.scorePolicy.impact.headcount")}</span>
                </h3>
                <p className={styles.avgLine}>
                  {t("grading.scorePolicy.impact.average", "平均")} {avg?.toFixed(2)}
                  <span className={styles.maxPart}> / {max?.toFixed(2)} {t("grading.scorePolicy.impact.points", "分")}</span>
                </p>
                {ranges.map((range) => {
                  const count = counts.get(range);
                  if (count === undefined) {
                    return <div key={range} className={styles.missing}><span>{range}</span>—</div>;
                  }
                  const value = t("grading.scorePolicy.impact.students", { count });
                  return (
                    <Meter
                      key={range}
                      className={styles.meter}
                      label={range}
                      value={count}
                      aria-label={`${title} ${range} · ${value}`}
                      ratio={count / peak}
                      tone={counts === before ? "muted" : "strong"}
                    />
                  );
                })}
              </section>
            ))}
          </div>
        )}

        {onBackToTargetSelection && (
          <>
            <hr className={styles.divider} />
            <div className={styles.backLink}>
              <Button kind="ghost" size="sm" onClick={onBackToTargetSelection}>
                ↩ {t("grading.scorePolicy.impact.reselectTargets", "重選目標題目")}
              </Button>
            </div>
          </>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose}>{t("grading.scorePolicy.impact.cancel", "取消")}</DialogCancel>
        <DialogAction kind={isDanger ? "danger" : "primary"} disabled={submitting || !impactResult} onClick={onConfirm}>
          {t("grading.scorePolicy.impact.apply", "確認套用")}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
