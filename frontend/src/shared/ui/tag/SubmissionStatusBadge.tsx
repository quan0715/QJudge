import React from "react";
import { StatusIndicator } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { getStatusConfig, translateVerdict } from "@/core/config/status.config";
import type {
  SubmissionStatus,
  TestCaseStatus,
} from "@/core/entities/submission.entity";

// =====================================================
// SubmissionStatusBadge
// =====================================================

export interface SubmissionStatusBadgeProps {
  /** Submission status or test case result status */
  status: SubmissionStatus | TestCaseStatus | string;
  /** Additional CSS class */
  className?: string;
}

/**
 * Unified badge for displaying submission status or test case result status.
 * Supports all SubmissionStatus values (AC, WA, TLE, etc.) and TestCaseStatus (passed, failed, pending).
 */
export const SubmissionStatusBadge: React.FC<SubmissionStatusBadgeProps> = ({
  status,
  className,
}) => {
  const { t } = useTranslation();
  const { tone } = getStatusConfig(status as SubmissionStatus);
  // Same wording as the result header, e.g. 答案錯誤 rather than a generic 未通過.
  const label = translateVerdict(t, status);
  return (
    <span className={className} title={label}>
      <StatusIndicator tone={tone}>{label}</StatusIndicator>
    </span>
  );
};
