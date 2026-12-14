import { Notice } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import type { BatchQuestionState } from "./batchGradingModel";
import styles from "./BatchGrading.module.scss";

export function BatchGradingQuestionNotice({ state }: { state: BatchQuestionState }) {
  const { t } = useTranslation("contest");
  const failed = state.status === "failed";
  const awaiting = state.status === "awaiting-approval";
  if (!failed && !awaiting && state.status !== "queued" && state.status !== "running") return null;

  return (
    <Notice
      className={styles.notice}
      tone={failed ? "danger" : awaiting ? "warning" : "accent"}
      title={failed
        ? t("grading.batch.noticeFailed")
        : awaiting ? t("grading.batch.noticeAwaitingApproval") : t("grading.batch.noticeRunning")}
      description={failed ? state.error : undefined}
    />
  );
}
