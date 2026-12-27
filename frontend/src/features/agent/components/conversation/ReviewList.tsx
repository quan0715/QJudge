import { useTranslation } from "react-i18next";
import { QuestionType } from "@/shared/ui/questionType";
import { Button, ChevronRight } from "@/shared/ui/kit";
import { useChangeText } from "../../hooks/useChangeText";
import type { ReviewNavigation } from "../../hooks/useReviewNavigation";
import styles from "./Conversation.module.scss";

interface ReviewListProps {
  navigation: ReviewNavigation;
  /** The question is not on screen beside the list. */
  leadsAway: boolean;
}

/** The changes that wait for the teacher; each row leads to its question. */
export function ReviewList({ navigation, leadsAway }: ReviewListProps) {
  const { t } = useTranslation("agent");
  const { review, items, canBegin, begin, select } = navigation;
  const changeText = useChangeText(review);
  if (canBegin) {
    return (
      <Button className={styles.show} onClick={begin}>
        {t("review.begin")}
      </Button>
    );
  }
  if (items.length === 0) return null;
  const allNew = items.every(({ proposal }) => proposal.kind === "create");
  return (
    <div className={styles.review}>
      {allNew && <p role="status">{t(items.length === 1 ? "oneDraft" : "newDrafts", { number: items.length })}</p>}
      <ul className={styles.changes} aria-label={t("review.list")}>
        {items.map((item) => {
          const { verdict, form } = review.drafts[item.proposal.key];
          const text = changeText(item.proposal);
          const created = item.proposal.kind === "create";
          const changed = item.proposal.kind === "update" && form.prompt !== review.originals[item.proposal.key]?.prompt;
          const preview = (created || changed ? form.prompt : "")
            .replace(/```[\s\S]*?(?:```|$)/g, " ")
            .replace(/^#{1,6}\s+/gm, "").replace(/\*\*|`/g, "").trim()
            .replace(/^([^\n]{0,48}?)[（(]\s*(\d+)\s*分\s*[）)](?=\s|$)/, (match, title, points) =>
              Number(points) === Number(form.score) ? title : match)
            .split(/\n\s*\n/)[0].replace(/\s+/g, " ").trim();
          return (
            <li key={item.id}>
              <Button kind="ghost" aria-current={navigation.shown?.id === item.id || undefined}
                onClick={() => select(item.id)}>
                <span className={styles.detail}>
                  <span className={styles.itemName}>{item.name}</span>
                  {created ? <QuestionType type={form.questionType} /> : <span>{text}</span>}
                  <span className={styles.points}>{t("pointsLabel", { number: form.score })}</span>
                  {verdict && (
                    <span className={styles.outcome}>{t(verdict === "apply" ? "review.toApply" : "review.toDecline")}</span>
                  )}
                </span>
                {preview && <span className={styles.preview}>{preview}</span>}
                {(leadsAway || navigation.shown?.id !== item.id) && <ChevronRight size={16} aria-hidden="true" />}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
