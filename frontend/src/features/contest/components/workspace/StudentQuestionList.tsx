import { useTranslation } from "react-i18next";
import { FlagFilled } from "@carbon/icons-react";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import type { ContestRuntimeNavigatorState } from "../../contexts/contestRuntimeNavigatorStore";
import { buildPaperQuestionLabels } from "../../domain/paperQuestionLabels";
import styles from "./StudentQuestionList.module.scss";

type Row = {
  id: string;
  label: string;
  title: string;
  answered: boolean;
  marked: boolean;
  judging: boolean;
  coding: boolean;
  verdict?: string;
  rejected: boolean;
};

export function StudentQuestionList({ navigator, collapsed }: { navigator: ContestRuntimeNavigatorState; collapsed: boolean }) {
  const { t } = useTranslation("contest");
  const typeLabel = useQuestionTypeLabel();
  const { items, activeIndex, answeredIds, markedIds, judgeStatuses } = navigator;
  const labels = buildPaperQuestionLabels(items.flatMap((item) => (item.kind === "question" ? [item.data] : [])));
  const rows: Row[] = items.map((item, index) => {
    const { id } = item.data;
    const coding = item.kind === "coding";
    const judge = coding ? judgeStatuses?.[item.data.problemId] : undefined;
    const answered = answeredIds.has(id) || (coding && (judge === "accepted" || item.data.userStatus === "AC"));
    const verdict = coding ? navigator.judgeVerdicts?.[item.data.problemId] ?? item.data.userStatus : undefined;
    const judging = judge === "judging" || (!judge && (verdict === "pending" || verdict === "judging"));
    return {
      id,
      coding,
      answered,
      judging,
      marked: Boolean(markedIds?.has(id)),
      rejected: judge === "rejected",
      verdict: verdict && verdict !== "NS" && verdict !== "AC" && !judging ? verdict : undefined,
      label: (coding ? item.data.label : labels.get(id)?.label) || String(index + 1),
      title: coding ? item.data.title : typeLabel(item.data.questionType),
    };
  });
  const counts = { count: rows.filter((row) => row.answered).length, total: rows.length };
  return (
    <section data-exam-tour="questions" className={styles.list} data-collapsed={collapsed || undefined}>
      {!collapsed && (
        <header className={styles.head}>
          <span>{t("studentWorkspace.questions")}</span>
          <span>
            {navigator.coding
              ? t("studentWorkspace.passed", "{{count}} / {{total}} 已通過", counts)
              : t("studentWorkspace.answered", "{{count}} / {{total}} 已答", counts)}
          </span>
        </header>
      )}
      <div className={styles.rows}>
        {rows.map((row, index) => (
          <button
            type="button"
            key={row.id}
            className={styles.row}
            aria-current={activeIndex === index || undefined}
            aria-busy={row.judging || undefined}
            aria-label={collapsed ? row.label + " " + row.title : undefined}
            title={collapsed ? row.title : undefined}
            data-state={row.marked ? "marked" : row.answered ? "answered" : "empty"}
            onClick={() => navigator.onSelect(index)}
          >
            <span className={styles.number}>{row.label}</span>
            {!collapsed && (
              <>
                <span className={styles.title}>{row.title}</span>
                <RowStatus row={row} markedLabel={t("workspace.status.marked")} answeredLabel={t("workspace.status.answered")} />
              </>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

function RowStatus({ row, markedLabel, answeredLabel }: { row: Row; markedLabel: string; answeredLabel: string }) {
  const { t } = useTranslation("contest");
  if (row.marked) return <FlagFilled size={12} className={styles.flag} aria-label={markedLabel} />;
  if (row.judging) return <span className={styles.judging}>{t("studentWorkspace.coding.judging", "評測中")}</span>;
  if (row.answered) {
    return row.coding
      ? <span className={styles.accepted}>AC</span>
      : <span className={styles.answered} role="img" aria-label={answeredLabel} />;
  }
  if (row.verdict || row.rejected) return <span className={styles.verdict}>{row.verdict}</span>;
  return null;
}
