import type React from "react";
import { useTranslation } from "react-i18next";
import { Close } from "@carbon/icons-react";
import { CaseValue, HiddenCaseNotice } from "../testcase/CaseValue";
import { Button } from "@/shared/ui/kit";
import { SubmissionStatus } from "./SubmissionStatus";
import { TestResultDiff } from "./TestResultDiff";
import type { TestResult } from "@/core/entities/submission.entity";
import styles from "./TestResultDetail.module.scss";

export interface TestResultDetailProps {
  /** 測試結果資料 */
  result: TestResult;
  /** 測試案例編號（從 1 開始） */
  index: number;
  /** 顯示模式 */
  variant?: "panel" | "modal" | "inline";
  /** 是否顯示 Diff 比對 */
  showDiff?: boolean;
  /** In the shallow exam output pane, show changed lines before the full values. */
  diffFirst?: boolean;
  /** 關閉事件（panel/modal 模式） */
  onClose?: () => void;
  /** 額外的 className */
  className?: string;
}

/**
 * 測試結果詳情元件
 * 顯示 Input / Output / Expected Output / Error / Diff
 */
export const TestResultDetail: React.FC<TestResultDetailProps> = ({
  result,
  index,
  variant = "panel",
  showDiff = true,
  diffFirst = false,
  onClose,
  className,
}) => {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  const { status, execTime, memoryUsage, isHidden, input, output, expectedOutput, errorMessage } = result;
  const diff = !isHidden && showDiff && (status === "WA" || status === "failed") &&
    output != null && expectedOutput != null && output !== expectedOutput
    ? <TestResultDiff expected={expectedOutput} actual={output} /> : null;

  return (
    <div data-hidden={isHidden || undefined} className={[styles.container, styles[variant], className].filter(Boolean).join(" ")}>
      <div className={styles.header}>
        <h3>{t("case", "第 {{index}} 筆", { index })}</h3>
        <SubmissionStatus status={status} />
        <div className={styles.stats}>
          {execTime != null && <span>{execTime < 1000 ? execTime + " ms" : (execTime / 1000).toFixed(2) + " s"}</span>}
          {memoryUsage != null && <span>{memoryUsage < 1024 ? memoryUsage + " KB" : (memoryUsage / 1024).toFixed(1) + " MB"}</span>}
        </div>
        {onClose && variant !== "inline" && (
          <Button kind="ghost" size="sm" aria-label={t("history.close", "關閉")} onClick={onClose}><Close size={16} /></Button>
        )}
      </div>
      {isHidden ? (
        <HiddenCaseNotice />
      ) : (
        <>
          {errorMessage && <pre className={styles.error}>{errorMessage}</pre>}
          {diffFirst && diff}
          {input != null && <CaseValue label={t("input", "輸入")} value={input} />}
          {(expectedOutput != null || output != null) && (
            <div className={styles.outputs}>
              {expectedOutput != null && <CaseValue label={t("expected", "預期輸出")} value={expectedOutput} />}
              {output != null && <CaseValue label={t("actual", "你的輸出")} value={output} />}
            </div>
          )}
          {!diffFirst && diff}
        </>
      )}
    </div>
  );
};

export default TestResultDetail;
