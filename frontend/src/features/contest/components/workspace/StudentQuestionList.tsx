import { codingAnswerState } from "../../domain/studentAnswerState";
import { useLayoutEffect, useRef } from "react";
import { StatusIndicator, Tooltip } from "@/shared/ui/kit";
import { plainPromptPreview } from "../../domain/plainPromptPreview";
import { useTranslation } from "react-i18next";
import { FlagFilled, WarningFilled } from "@carbon/icons-react";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import type { ContestRuntimeNavigatorState } from "../../contexts/contestRuntimeNavigatorStore";
import { buildPaperQuestionLabels } from "../../domain/paperQuestionLabels";
import styles from "./StudentQuestionList.module.scss";

type Row = {
  id: string;
  label: string;
  title: string;
  preview?: string;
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
  const { items, activeIndex, answeredIds, markedIds } = navigator;
  const current = useRef<HTMLButtonElement>(null);
  const activeId = items[activeIndex]?.data.id;
  useLayoutEffect(() => {
    current.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeId, activeIndex, collapsed]);

  const labels = buildPaperQuestionLabels(items.flatMap((item) => (item.kind === "question" ? [item.data] : [])));
  const rows: Row[] = items.map((item, index) => {
    const { id } = item.data;
    const coding = item.kind === "coding";
    const progress = coding ? codingAnswerState(item.data, navigator) : undefined;
    return {
      id,
      coding,
      answered: progress?.accepted ?? answeredIds.has(id),
      judging: progress?.judging ?? false,
      marked: Boolean(markedIds?.has(id)),
      rejected: progress?.rejected ?? false,
      verdict: progress?.verdict,
      label: (coding ? item.data.label : labels.get(id)?.label) || String(index + 1),
      preview: coding ? undefined : plainPromptPreview(item.data.prompt ?? ""),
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
        {rows.map((row, index) => {
          const unsaved = navigator.unsavedIds?.has(row.id);
          const state = row.judging ? t("studentWorkspace.coding.judging", "評測中")
            : row.answered ? (row.coding ? "AC" : t("workspace.status.answered"))
            : row.verdict ?? (row.rejected ? t("workspace.status.attempted")
              : row.coding ? t("workspace.status.notSubmitted") : t("workspace.status.unanswered"));
          const description = [row.title, row.preview, state, unsaved && t("studentWorkspace.saveFailed"), row.marked && t("workspace.status.marked")].filter(Boolean).join(" · ");
          const button = (
            <button
              type="button"
              key={row.id}
              ref={activeIndex === index ? current : undefined}
              className={styles.row}
              aria-current={activeIndex === index || undefined}
              aria-busy={row.judging || undefined}
              aria-label={collapsed ? row.label + " " + description : undefined}
              title={collapsed ? undefined : row.preview}
              data-state={row.marked ? "marked" : row.answered ? "answered" : "empty"}
              onClick={() => navigator.onSelect(index)}
            >
              <span className={styles.number} data-long={row.label.length > 3 || undefined}>{row.label}</span>
              {collapsed ? (
                <span className={styles.corner} aria-hidden="true">
                  {row.marked && <StatusIndicator iconOnly tone="warning" icon={FlagFilled} />}
                  {unsaved ? <StatusIndicator iconOnly tone="danger" icon={WarningFilled} />
                    : row.judging ? <StatusIndicator iconOnly tone="accent" />
                    : row.answered ? <StatusIndicator iconOnly tone="success" />
                    : row.verdict || row.rejected ? <StatusIndicator iconOnly tone="danger" />
                    : null}
                </span>
              ) : (
                <>
                  <span className={styles.title}>
                    {row.preview ? (
                      <>
                        <span className={styles.kind}>{row.title}</span>
                        <span className={styles.preview}>{row.preview}</span>
                      </>
                    ) : row.title}
                  </span>
                  <span className={styles.status}>
                    {row.marked && <StatusIndicator iconOnly tone="warning" icon={FlagFilled}>{t("workspace.status.marked")}</StatusIndicator>}
                    {unsaved && <StatusIndicator iconOnly tone="danger" icon={WarningFilled}>{t("studentWorkspace.saveFailed")}</StatusIndicator>}
                    <RowStatus row={row} answeredLabel={t("workspace.status.answered")} />
                  </span>
                </>
              )}
            </button>
          );
          return collapsed ? <Tooltip key={row.id} label={description} side="right">{button}</Tooltip> : button;
        })}
      </div>
    </section>
  );
}

function RowStatus({ row, answeredLabel }: { row: Row; answeredLabel: string }) {
  const { t } = useTranslation("contest");
  if (!row.coding) {
    return (
      <StatusIndicator iconOnly tone={row.answered ? "success" : "neutral"}>
        {row.answered ? answeredLabel : t("workspace.status.unanswered", "未作答")}
      </StatusIndicator>
    );
  }
  if (row.judging) return <span className={styles.judging}>{t("studentWorkspace.coding.judging", "評測中")}</span>;
  if (row.answered) return <span className={styles.accepted}>AC</span>;
  if (row.verdict || row.rejected) return <span className={styles.verdict}>{row.verdict ?? t("workspace.status.attempted")}</span>;
  return null;
}
