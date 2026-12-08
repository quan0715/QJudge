import type { ReactNode } from "react";
import { WarningAlt } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { QuestionListRail, type QuestionListMove, type QuestionListRow } from "@/features/contest/components/questionList/QuestionListRail";
import type { PaperMoveTarget } from "@/features/contest/domain/paperMoveModel";
import { Button } from "@/shared/ui/kit";
import { QUESTION_KIND_ICON } from "@/shared/ui/questionType";
import type { EditRailRow } from "./editRailModel";
import { WorkbenchQuestionTypeMenu, type AddMenuChoice } from "./WorkbenchQuestionTypeMenu";
import styles from "./WorkbenchEdit.module.scss";

export interface WorkbenchEditRailProps {
  header: ReactNode;
  /** Set when the rail is the sidebar's second level: it names the view above the list. */
  title?: string;
  rows: EditRailRow[];
  activeKey: string | null;
  locked: boolean;
  issueCount: number;
  /** The paper's full score. */
  totalScore: number;
  onSelect(key: string): void;
  onMove(itemId: string, target: PaperMoveTarget): void | Promise<void>;
  onAdd(choice: AddMenuChoice): void;
  onOpenPublishCheck(): void;
}

const toListRow = (row: EditRailRow): QuestionListRow => ({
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
  header,
  title,
  rows,
  activeKey,
  locked,
  issueCount,
  totalScore,
  onSelect,
  onMove,
  onAdd,
  onOpenPublishCheck,
}: WorkbenchEditRailProps) {
  const { t } = useTranslation("contest");
  const byKey = new Map(rows.map((row) => [row.key, row]));

  const move = ({ key, neighborKey, position }: QuestionListMove) => {
    const row = byKey.get(key);
    const neighbor = byKey.get(neighborKey);
    if (!row || !neighbor) return;
    const target: PaperMoveTarget =
      row.kind === "child"
        ? { zone: "group", groupId: row.blockId, refQuestionId: neighbor.questionId!, position }
        : { zone: "top", refBlockId: neighbor.blockId, position };
    return onMove(row.questionId ?? row.blockId, target);
  };

  return (
    <QuestionListRail
      label={t("workbench.edit.questions", "題目")}
      title={title}
      header={header}
      total={totalScore}
      rows={rows.map(toListRow)}
      activeKey={activeKey}
      locked={locked}
      addAction={<WorkbenchQuestionTypeMenu toolbar onAdd={onAdd} />}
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
      onMove={move}
    />
  );
}
