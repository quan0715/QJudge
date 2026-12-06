import { useTranslation } from "react-i18next";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import styles from "./GradeAppealStatusTag.module.scss";

export default function GradeAppealStatusTag({ appeal }: { appeal: GradeAppeal }) {
  const { t } = useTranslation("contest");

  if (appeal.status === "closed") {
    return (
      <span className={styles.status} data-state="closed">
        {t("gradeAppeal.statusClosed", "已結案")}
      </span>
    );
  }

  if (appeal.waiting_for === "student") {
    return (
      <span className={styles.status} data-state="student">
        {t("gradeAppeal.waitingForStudent", "等待考生回覆")}
      </span>
    );
  }

  if (appeal.waiting_for === "staff") {
    return (
      <span className={styles.status} data-state="staff">
        {t("gradeAppeal.waitingForStaff", "等待教師回覆")}
      </span>
    );
  }

  return (
    <span className={styles.status} data-state="open">
      {t("gradeAppeal.statusOpen", "未結案")}
    </span>
  );
}
