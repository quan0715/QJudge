import { WarningAltFilled as WarningFilled, Checkmark, Close, InProgress } from "@popcornt/ui";
import { FlagFilled } from "@/shared/ui/kit/StudentIcons";
import { codingAnswerState } from "../../domain/studentAnswerState";
import { useLayoutEffect, useRef } from "react";
import { StatusIndicator, Tooltip } from "@/shared/ui/kit";
import { plainPromptPreview } from "../../domain/plainPromptPreview";
import { useTranslation } from "react-i18next";
import { translateVerdict } from "@/core/config/status.config";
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
  return (
    <section data-exam-tour="questions" aria-label={t("studentWorkspace.questions")}
      className={styles.list} data-collapsed={collapsed || undefined}>
      <div className={styles.rows}>
        {rows.map((row, index) => {
          const unsaved = navigator.unsavedIds?.has(row.id);
          const passed = row.coding && row.answered && !row.judging && !unsaved;
          const verdict = row.coding && !row.judging ? (row.answered ? "AC" : row.verdict) : undefined;
          const state = row.judging ? t("studentWorkspace.coding.judging", "評測中")
            : verdict ? verdict + " " + translateVerdict(t, verdict)
            : row.rejected ? t("workspace.status.attempted")
            : row.coding ? t("workspace.status.notSubmitted", "未提交")
            : row.answered ? t("workspace.status.answered") : t("workspace.status.unanswered");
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
              title={collapsed ? undefined : row.coding ? row.title : row.preview}
              data-coding={row.coding || undefined}
              data-passed={passed || undefined}
              data-state={row.marked ? "marked" : row.answered ? "answered" : "empty"}
              onClick={() => navigator.onSelect(index)}
            >
              <span className={styles.number} data-long={row.label.length > 3 || undefined}>
                {row.coding ? (
                  <span className={styles.letter}>
                    {collapsed && passed ? <Checkmark size={20} aria-hidden="true" /> : row.label}
                  </span>
                ) : row.label}
              </span>
              {collapsed && (!row.coding || unsaved) && (
                <span className={styles.corner} aria-hidden="true">
                  {row.marked && <StatusIndicator iconOnly tone="warning" icon={FlagFilled} />}
                  {unsaved ? <StatusIndicator iconOnly tone="danger" icon={WarningFilled} />
                    : row.answered ? <StatusIndicator iconOnly tone="success" />
                    : null}
                </span>
              )}
              {!collapsed && (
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
                    <RowStatus row={row} label={state} />
                  </span>
                </>
              )}
            </button>
          );
          return collapsed ? <Tooltip key={row.id} label={row.label + "　" + description} side="right">{button}</Tooltip> : button;
        })}
      </div>
    </section>
  );
}

function RowStatus({ row, label }: { row: Row; label: string }) {
  if (row.coding) {
    if (row.judging) return <StatusIndicator iconOnly tone="neutral" icon={InProgress}>{label}</StatusIndicator>;
    if (row.answered) return <StatusIndicator iconOnly tone="success" icon={Checkmark}>{label}</StatusIndicator>;
    if (row.rejected) return <StatusIndicator iconOnly tone="danger" icon={Close}>{label}</StatusIndicator>;
  }
  return <StatusIndicator iconOnly tone={row.answered ? "success" : "neutral"}>{label}</StatusIndicator>;
}
