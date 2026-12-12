import { InlineNotification } from "@carbon/react";
import { useTranslation } from "react-i18next";
import type { BatchQuestionState } from "./batchGradingModel";
import styles from "./BatchGrading.module.scss";

export function BatchGradingQuestionNotice({ state }: { state: BatchQuestionState }) {
  const { t } = useTranslation("contest");
  const failed = state.status === "failed";
  const awaiting = state.status === "awaiting-approval";
  if (!failed && !awaiting && state.status !== "queued" && state.status !== "running") return null;

  return (
    <InlineNotification
      className={styles.notice}
      kind={failed ? "error" : awaiting ? "warning" : "info"}
      lowContrast
      hideCloseButton
      title={failed
        ? t("grading.batch.noticeFailed")
        : awaiting ? t("grading.batch.noticeAwaitingApproval") : t("grading.batch.noticeRunning")}
      subtitle={failed ? state.error : undefined}
    />
  );
}
