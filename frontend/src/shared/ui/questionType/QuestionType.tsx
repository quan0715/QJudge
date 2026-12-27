import styles from "./QuestionType.module.scss";
import { type QuestionKind, QUESTION_KIND_ICON, useQuestionTypeLabel } from "./questionKinds";

type QuestionTypeProps = {
  type: QuestionKind;
  /** icon-label (default), label alone, or icon alone named by the label. */
  display?: "icon-label" | "label" | "icon";
  size?: 16 | 20;
  /** Icon only: hide it from assistive tech when the surrounding control already names the question. */
  decorative?: boolean;
};

/** How a question's kind is shown everywhere: one icon set, one label source, three densities. */
export function QuestionType({ type, display = "icon-label", size = 16, decorative = false }: QuestionTypeProps) {
  const label = useQuestionTypeLabel()(type);
  const Icon = QUESTION_KIND_ICON[type];
  if (display === "label") return <span className={styles.type}>{label}</span>;
  if (display === "icon") {
    if (decorative) {
      return (
        <span className={styles.type} title={label} aria-hidden="true">
          <Icon size={size} aria-hidden />
        </span>
      );
    }
    return (
      <span className={styles.type} role="img" aria-label={label} title={label}>
        <Icon size={size} aria-hidden />
      </span>
    );
  }
  return (
    <span className={styles.type}>
      <Icon size={size} aria-hidden />
      <span className={styles.label}>{label}</span>
    </span>
  );
}
