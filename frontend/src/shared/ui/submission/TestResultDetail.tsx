import type React from "react";
import { useTranslation } from "react-i18next";
import { Checkmark, Close, Copy } from "@carbon/icons-react";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button, Tooltip } from "@/shared/ui/kit";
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
  /** Keep mismatches visible in short solver panes. */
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
    <div className={[styles.container, styles[variant], className].filter(Boolean).join(" ")}>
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
      {isHidden ? <p className={styles.notice}>{t("hiddenCase", "隱藏測資不顯示輸入與輸出。")}</p> : (
        <>
          {errorMessage && <pre className={styles.error}>{errorMessage}</pre>}
          {diffFirst && diff}
          {input != null && <Value label={t("input", "輸入")} value={input} />}
          {(expectedOutput != null || output != null) && (
            <div className={styles.outputs}>
              {expectedOutput != null && <Value label={t("expected", "預期輸出")} value={expectedOutput} />}
              {output != null && <Value label={t("actual", "你的輸出")} value={output} />}
            </div>
          )}
          {!diffFirst && diff}
        </>
      )}
    </div>
  );
};

function Value({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  const { copy, isCopied } = useCopyText();
  const action = isCopied ? t("history.copied", "已複製") : t("copyValue", "複製{{label}}", { label });
  return (
    <div className={styles.value}>
      <div>
        <span>{label}</span>
        {value && <Tooltip label={action}>
          <Button kind="ghost" size="sm" aria-label={action} onClick={() => copy(value)}>
            {isCopied ? <Checkmark size={14} /> : <Copy size={14} />}
          </Button>
        </Tooltip>}
      </div>
      <pre>{value || t("emptyValue", "（空白）")}</pre>
    </div>
  );
}

export default TestResultDetail;
