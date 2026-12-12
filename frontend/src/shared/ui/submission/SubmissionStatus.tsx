import { useTranslation } from "react-i18next";
import { translateVerdict } from "@/core/config/status.config";
import type { Submission } from "@/core/entities/submission.entity";
import { StatusIndicator, type StatusTone } from "@/shared/ui/kit";

function tone(status: Submission["status"]): StatusTone {
  if (status === "AC" || status === "passed") return "success";
  if (status === "judging") return "accent";
  if (["pending", "NS", "info"].includes(status)) return "neutral";
  return "danger";
}

export function SubmissionStatus({ status, iconOnly }: { status: Submission["status"]; iconOnly?: boolean }) {
  const { t } = useTranslation();
  const label = status === "pending" ? t("solver.queued", "排隊中")
    : status === "judging" ? t("solver.judging", "判題中") : translateVerdict(t, status);
  return <span title={status}><StatusIndicator iconOnly={iconOnly} tone={tone(status)}>{label}</StatusIndicator></span>;
}
