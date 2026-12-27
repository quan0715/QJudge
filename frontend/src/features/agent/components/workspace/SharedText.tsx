import { useTranslation } from "react-i18next";
import type { ExamQuestionGroup } from "@/core/entities/contest.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./Workspace.module.scss";

/** What all questions of a group refer to. It belongs to none of them, so it is not edited here. */
export function SharedText({ group: { title, sharedStemMarkdown } }: { group: ExamQuestionGroup }) {
  const { t } = useTranslation("agent");
  if (!title.trim() && !sharedStemMarkdown.trim()) return null;
  return (
    <section className={styles.group} aria-label={t("workspace.group")}>
      {title.trim() && <h3>{title}</h3>}
      {sharedStemMarkdown.trim() && (
        <MarkdownRenderer enableMath enableHighlight>
          {sharedStemMarkdown}
        </MarkdownRenderer>
      )}
    </section>
  );
}
