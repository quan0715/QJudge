import type { SubmissionStatus } from '@/core/entities/submission.entity';

export interface StatusConfig {
  tone: "neutral" | "success" | "danger" | "warning" | "accent";
  labelKey: string;
}

/** Only these two submission states need another judge result. */
export function isSubmissionInProgress(status: string | null | undefined): status is "pending" | "judging" {
  return status === "pending" || status === "judging";
}

/** How often a pending or judging submission is re-fetched. */
export const SUBMISSION_POLL_INTERVAL_MS = 2000;

export const SUBMISSION_STATUS_CONFIG: Record<SubmissionStatus, StatusConfig> = {
  'AC': { tone: 'success', labelKey: 'common:status.success' },
  'WA': { tone: 'danger', labelKey: 'common:status.notPassed' },
  'TLE': { tone: 'warning', labelKey: 'common:status.notPassed' },
  'MLE': { tone: 'warning', labelKey: 'common:status.notPassed' },
  'RE': { tone: 'danger', labelKey: 'common:status.notPassed' },
  'CE': { tone: 'danger', labelKey: 'common:status.failed' },
  'KR': { tone: 'danger', labelKey: 'common:status.notPassed' },
  'NS': { tone: 'neutral', labelKey: 'common:status.draft' },
  'pending': { tone: 'neutral', labelKey: 'common:status.pending' },
  'judging': { tone: 'accent', labelKey: 'common:action.processing' },
  'SE': { tone: 'danger', labelKey: 'common:status.failed' },
  // TestCase result statuses (for unified handling)
  'passed': { tone: 'success', labelKey: 'common:status.success' },
  'failed': { tone: 'danger', labelKey: 'common:status.failed' },
  // Test-run status for custom test cases (no expected output to compare)
  'info': { tone: 'accent', labelKey: 'common:status.active' },
};

/** Judge verdicts by name, for students reading their own result; zh-TW is the fallback text. */
const VERDICTS: Partial<Record<SubmissionStatus, [key: string, fallback: string]>> = {
  AC: ['common:verdict.AC', '通過'],
  WA: ['common:verdict.WA', '答案錯誤'],
  TLE: ['common:verdict.TLE', '執行超時'],
  MLE: ['common:verdict.MLE', '記憶體超限'],
  RE: ['common:verdict.RE', '執行錯誤'],
  CE: ['common:verdict.CE', '編譯錯誤'],
  SE: ['common:verdict.SE', '系統錯誤'],
  KR: ['common:verdict.KR', '強制終止'],
};

/** The verdict's own name (e.g. 答案錯誤) where there is one, otherwise the generic status label. */
export function translateVerdict(t: (key: string, fallback: string) => string, status: SubmissionStatus | string): string {
  const verdict = VERDICTS[status as SubmissionStatus];
  return verdict ? t(verdict[0], verdict[1]) : t(getStatusConfig(status as SubmissionStatus).labelKey, status);
}

export function getStatusConfig(status: SubmissionStatus): StatusConfig {
  return SUBMISSION_STATUS_CONFIG[status] || { tone: 'neutral', labelKey: status };
}

