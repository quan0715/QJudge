import { WarningAltFilled as WarningAlt } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { QuestionListRail, type QuestionListMove, type QuestionListRow } from "@/features/contest/components/questionList/QuestionListRail";
import type { PaperMoveTarget } from "@/features/contest/domain/paperMoveModel";
import { Button } from "@/shared/ui/kit";
import { QUESTION_KIND_ICON } from "@/shared/ui/questionType";
import { TranslateExamTool } from "@/features/contest/components/translations/TranslateExamTool";
import { useTranslationRowStatus } from "@/features/contest/components/translations/useTranslationRowStatus";
import type { EditRailRow } from "./editRailModel";
import { WorkbenchQuestionTypeMenu, type AddMenuChoice } from "./WorkbenchQuestionTypeMenu";
import styles from "./WorkbenchEdit.module.scss";

export interface WorkbenchEditRailProps {
  title: string;
  filter?: React.ReactNode;
  rows: EditRailRow[];
  activeKey: string | null;
  issueCount: number;
  /** The paper's full score. */
  totalScore: number;
  onSelect(key: string): void;
  onMove?(itemId: string, target: PaperMoveTarget): void | Promise<void>;
  onAdd(choice: AddMenuChoice): void;
  onOpenPublishCheck(): void;
}

const toListRow = (row: EditRailRow, status?: QuestionListRow["status"]): QuestionListRow => ({
  status,
  key: row.key,
  label: row.label,
  title: row.title,
  icon: QUESTION_KIND_ICON[row.questionType ?? "group"],
  iconLabel: row.typeText,
  hasIssue: row.hasIssue,
  score: row.score,
  group: row.kind === "group",
  parentKey: row.kind === "child" ? row.blockId : undefined,
});

/** A paper's question list: the shared list, fed with the paper's rows and moving blocks or group children. */
export function WorkbenchEditRail({
  title,
  filter,
  rows,
  activeKey,
  issueCount,
  totalScore,
  onSelect,
  onMove,
  onAdd,
  onOpenPublishCheck,
}: WorkbenchEditRailProps) {
  const { t } = useTranslation("contest");
  const translationStatus = useTranslationRowStatus();
  const byKey = new Map(rows.map((row) => [row.key, row]));

  const move = ({ key, neighborKey, position }: QuestionListMove) => {
    const row = byKey.get(key);
    const neighbor = byKey.get(neighborKey);
    if (!row || !neighbor) return;
    const target: PaperMoveTarget =
      row.kind === "child"
        ? { zone: "group", groupId: row.blockId, refQuestionId: neighbor.questionId!, position }
        : { zone: "top", refBlockId: neighbor.blockId, position };
    return onMove?.(row.questionId ?? row.blockId, target);
  };

  return (
    <QuestionListRail
      label={t("workbench.edit.questions", "題目")}
      title={title}
      total={totalScore}
      rows={rows.map((row) => toListRow(row, translationStatus(row.questionId)))}
      activeKey={activeKey}
      addAction={<WorkbenchQuestionTypeMenu toolbar onAdd={onAdd} />}
      tools={<TranslateExamTool />}
      footer={
        issueCount > 0 ? (
          <section
            role="region"
            aria-label={t("workbench.edit.publishCheck", "發布前檢查")}
            className={styles.publishNotice}
          >
            <div className={styles.publishNoticeBody}>
              <WarningAlt size={16} className={styles.warning} aria-hidden="true" />
              <span>{t("workbench.edit.publishCount", "發布前檢查 {{count}} 項", { count: issueCount })}</span>
            </div>
            <Button kind="ghost" size="sm" data-navigation="" onClick={onOpenPublishCheck}>
              {t("workbench.edit.reviewChecks", "查看")}
            </Button>
          </section>
        ) : undefined
      }
      onSelect={onSelect}
      filter={filter}
      onMove={onMove && move}
    />
  );
}
