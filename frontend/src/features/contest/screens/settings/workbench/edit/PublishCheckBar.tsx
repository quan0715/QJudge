import { ArrowLeft } from "@/shared/ui/kit/TeacherIcons";
import { ArrowRight } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { ExamPublishIssueItem } from "@/features/contest/domain/examPublishIssues";
import { Button } from "@/shared/ui/kit";
import styles from "./WorkbenchEdit.module.scss";

export interface PublishCheckBarProps {
  items: ExamPublishIssueItem[];
  current: ExamPublishIssueItem;
  index: number;
  resolved: boolean;
  onGo(item: ExamPublishIssueItem): void;
  onOpenAll(): void;
  onExit(): void;
}

export function PublishCheckBar({
  items,
  current,
  index,
  resolved,
  onGo,
  onOpenAll,
  onExit,
}: PublishCheckBarProps) {
  const { t } = useTranslation("contest");
  if (!items.length) return null;
  const previous = items[index - 1];
  const next = items[resolved ? index : index + 1];

  return (
    <nav
      className={styles.publishBar}
      aria-label={t("workbench.edit.checkNavigation", "發布前檢查導覽")}
    >
      <span className={styles.checkCategory}>
        {t("workbench.edit.publishCheck", "發布前檢查")}
        <strong>
          {current.kind === "missingAnswer"
            ? t("workbench.edit.missingAnswer", "未設定正確答案")
            : t("workbench.edit.defaultContent", "仍是預設內容")}
        </strong>
      </span>
      <span>
        {resolved
          ? t("workbench.edit.issueFixed", "已修好，還有 {{count}} 項", {
              count: items.length,
            })
          : `${index + 1}/${items.length}`}
      </span>
      <Button
        kind="ghost"
        size="sm"
        data-navigation=""
        disabled={!previous}
        onClick={() => {
          if (previous) onGo(previous);
        }}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        <span>{t("workbench.edit.previousIssue", "上一項")}</span>
      </Button>
      <Button
        kind="ghost"
        size="sm"
        data-navigation=""
        disabled={!next}
        onClick={() => {
          if (next) onGo(next);
        }}
      >
        <span>{t("workbench.edit.nextIssue", "下一項")}</span>
        <ArrowRight size={14} aria-hidden="true" />
      </Button>
      <Button kind="ghost" size="sm" data-navigation="" onClick={onOpenAll}>
        {t("workbench.edit.allIssues", "全部項目")}
      </Button>
      <Button kind="ghost" size="sm" data-navigation="" onClick={onExit}>
        {t("workbench.edit.exitCheck", "結束檢查")}
      </Button>
    </nav>
  );
}
