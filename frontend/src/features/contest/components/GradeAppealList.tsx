import { useTranslation } from "react-i18next";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { sortAppeals } from "../domain/gradeAppeals";
import GradeAppealStatusTag from "./GradeAppealStatusTag";
import styles from "./GradeAppealList.module.scss";

type GradeAppealListProps = {
  appeals: GradeAppeal[];
  activeId: number | null;
  onSelect(appeal: GradeAppeal): void;
};

/** Grade appeals as compact rows: who, which question, and whose turn it is. */
export function GradeAppealList({ appeals, activeId, onSelect }: GradeAppealListProps) {
  const { t } = useTranslation("contest");
  return (
    <ul className={styles.list} aria-label={t("gradeAppeal.title", "成績申訴")}>
      {sortAppeals(appeals).map((appeal) => (
        <li key={appeal.id}>
          <button type="button" className={styles.row} aria-current={appeal.id === activeId || undefined} onClick={() => onSelect(appeal)}>
            <span className={styles.who}>{appeal.student_username}</span>
            <span className={styles.question}>{(appeal.question_label ?? appeal.question_order + 1) + "."}</span>
            <GradeAppealStatusTag appeal={appeal} />
          </button>
        </li>
      ))}
    </ul>
  );
}
