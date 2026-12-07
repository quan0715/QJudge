import { useTranslation } from "react-i18next";
import { PendingFilled } from "@carbon/icons-react";
import { StatusIndicator, type StatusSpec } from "@/shared/ui/kit";
import type { BatchQuestionStatus } from "./batchGradingModel";

/** Batch AI grading per question: waits, runs, waits for the teacher to approve, then settles. */
export const BATCH_STATUS: Partial<Record<BatchQuestionStatus, StatusSpec & { key: string }>> = {
  queued: { tone: "neutral", key: "queued" },
  running: { tone: "accent", key: "running" },
  "awaiting-approval": { tone: "accent", icon: PendingFilled, key: "awaitingApproval" },
  completed: { tone: "success", key: "completed" },
  failed: { tone: "danger", key: "failed" },
  cancelled: { tone: "neutral", key: "cancelled" },
};

export function BatchStatusTag({ status }: { status: BatchQuestionStatus }) {
  const { t } = useTranslation("contest");
  const config = BATCH_STATUS[status];
  if (!config) return null;
  return (
    <StatusIndicator tone={config.tone} icon={config.icon}>
      {t(`grading.batch.status.${config.key}`)}
    </StatusIndicator>
  );
}
