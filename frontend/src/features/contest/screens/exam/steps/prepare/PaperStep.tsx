import { useTranslation } from "react-i18next";
import type { ContestType } from "@/core/entities/contest.entity";
import { Button } from "@/shared/ui/kit";
import { useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { issueQuestions, type IssueKind, type ScoreBar, type ScoreBarGroup } from "./prepareModel";
import { StepRow, StepToggle } from "./PrepareSteps";
import { ScoreBars } from "./ScoreBars";
import styles from "./PrepareOverview.module.scss";

const DIFFICULTY_FALLBACK: Record<string, string> = { easy: "Easy", medium: "Medium", hard: "Hard", unset: "未分級" };

type PaperStepProps = {
  contestType: ContestType;
  count: number;
  totalScore: number;
  bars: ScoreBar[];
  groups: ScoreBarGroup[];
  done: boolean;
  current: boolean;
  /** Opens one question in the editor, or the editor itself when no question is given. */
  onCompose(questionId?: string): void;
};

/** Step one: the paper in a big thin figure and a chart of every question's score, with the next question to fix under it. */
export function PaperStep({ contestType, count, totalScore, bars, groups, done, current, onCompose }: PaperStepProps) {
  const { t } = useTranslation("contest");
  const kindLabel = useQuestionTypeLabel();
  const isPaper = contestType === "paper_exam";
  const groupLabel = (key: string) =>
    isPaper ? kindLabel(key as QuestionKind) : t("examWorkspace.prepare.difficulty." + key, DIFFICULTY_FALLBACK[key] ?? key);
  const issueLabel = (kind: IssueKind) =>
    kind === "missingAnswer"
      ? t("examWorkspace.prepare.issueMissingAnswer", "缺參考答案")
      : t("examWorkspace.prepare.issueDefaultContent", "預設題幹待修改");
  const fixes = issueQuestions(bars);
  const next = fixes[0];
  const distribution = groups.reduce<Record<string, number>>((counts, group) => {
    counts[group.key] = (counts[group.key] ?? 0) + group.count;
    return counts;
  }, {});
  const path = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.path." + key, fallback, options);
  // A question opens in the editor on a paper; the coding editor has no way to open one problem, so it opens whole.
  const open = (id: string) => onCompose(isPaper ? id : undefined);

  return (
    <StepRow index={1} title={isPaper ? t("examWorkspace.prepare.paperTitle", "試卷") : t("examWorkspace.prepare.problemsTitle", "題目")}
      done={done} current={current}
      aside={count > 0 && <StepToggle onClick={() => onCompose()}>{path("editQuestions", "編輯題目")} →</StepToggle>}>
      <div className={styles.paper}>
        <div className={styles.lead}>
          <p className={styles.figure}>{count}<span>{path("questionsUnit", "題")}</span></p>
          {count > 0 && (
            <p className={styles.meta}>
              {[
                totalScore > 0 ? t("examWorkspace.overview.fullMark", "滿分 {{score}}", { score: formatScoreCompact(totalScore) }) : null,
                ...Object.entries(distribution).map(([key, value]) => groupLabel(key) + " " + value),
              ].filter(Boolean).map((item, index) => (
                <span key={index} className={styles.metaItem}>{index > 0 && <span aria-hidden="true">· </span>}{item}</span>
              ))}
            </p>
          )}
        </div>
        {count === 0 ? (
          <div className={styles.empty}>
            <Button kind="primary" data-navigation="" onClick={() => onCompose()}>{path("startComposing", "開始出題")}</Button>
          </div>
        ) : bars.length > 0 && (
          <ScoreBars bars={bars} groups={groups} label={path("chartTitle", "每題配分")}
            groupLabel={groupLabel} issueLabel={issueLabel} onSelect={open} />
        )}
      </div>
      {next && (
        <div className={styles.next}>
          <span className={styles.nextText}>
            {path("nextIssue", "第 {{label}} 題 {{kinds}}", { label: next.label, kinds: next.kinds.map(issueLabel).join("、") })}
          </span>
          {fixes.length > 1 && <span className={styles.meta}>{path("moreIssues", "還有 {{count}} 題", { count: fixes.length - 1 })}</span>}
          <button type="button" data-navigation="" className={styles.fix} onClick={() => open(next.id)}>{path("fixThis", "修正這題")} →</button>
        </div>
      )}
    </StepRow>
  );
}
