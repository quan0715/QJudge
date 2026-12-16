import type React from "react";
import { useTranslation } from "react-i18next";
import { Copy, TrashCan, Close } from "@popcornt/ui";
import { Button, TextArea, Tooltip } from "@/shared/ui/kit";
import { CaseValue, HiddenCaseNotice } from "./CaseValue";
import type { TestCaseData } from "@/core/entities/testcase.entity";
import { isHiddenTestCase } from "@/core/entities/testcase.entity";
import styles from "./TestCaseDetail.module.scss";

export type TestCaseDetailMode = "readonly" | "writable" | "hidden";

export interface TestCaseDetailProps {
  /** 測試案例資料 */
  testCase: TestCaseData | null;
  /** 測試案例編號（從 1 開始） */
  index?: number;
  embedded?: boolean;
  /** 顯示模式 */
  mode?: TestCaseDetailMode;
  /** 更新 Input */
  onInputChange?: (value: string) => void;
  /** 更新 Expected Output */
  onOutputChange?: (value: string) => void;
  /** 刪除測資（custom only） */
  onDelete?: () => void;
  /** 複製為自訂測資（sample only） */
  onDuplicate?: () => void;
  /** 關閉 */
  onClose?: () => void;
  /** 額外 CSS class */
  className?: string;
  /** writable 模式 Input 欄位的 ref */
  inputRef?: React.Ref<HTMLTextAreaElement>;
}

/**
 * 測試案例詳情元件
 * 支援 readonly / writable / hidden 三種模式
 */
export const TestCaseDetail: React.FC<TestCaseDetailProps> = ({
  testCase,
  index,
  embedded = false,
  mode = "readonly",
  onInputChange,
  onOutputChange,
  onDelete,
  onDuplicate,
  onClose,
  className,
  inputRef,
}) => {

  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  if (!testCase) {
    return <div className={styles.empty}>{t("noCases", "尚無測資")}</div>;
  }

  const { input, output, source } = testCase;
  const hidden = mode === "hidden" || isHiddenTestCase(testCase);
  const duplicate = t("duplicateCase", "複製為自訂測資");
  const remove = t("remove", "刪除測資");
  const close = t("history.close", "關閉");

  return (
    <div className={[styles.container, className].filter(Boolean).join(" ")}>
      {!embedded && <div className={styles.header}>
        <h3>{index ? t("case", "第 {{index}} 筆", { index }) : t("cases", "測資")}</h3>
        {!hidden && source === "sample" && onDuplicate && (
          <Tooltip label={duplicate}>
            <Button kind="ghost" size="sm" aria-label={duplicate} onClick={onDuplicate}>
              <Copy size={16} />
            </Button>
          </Tooltip>
        )}
        {!hidden && source === "custom" && onDelete && (
          <Tooltip label={remove}>
            <Button kind="ghost" size="sm" aria-label={remove} onClick={onDelete}>
              <TrashCan size={16} />
            </Button>
          </Tooltip>
        )}
        {onClose && (
          <Tooltip label={close}>
            <Button kind="ghost" size="sm" aria-label={close} onClick={onClose}><Close size={16} /></Button>
          </Tooltip>
        )}
      </div>}
      {hidden ? <HiddenCaseNotice /> : mode === "writable" ? (
        <div className={styles.fields}>
          <TextArea
            ref={inputRef}
            label={t("input", "輸入")}
            placeholder={t("inputHint", "輸入測試資料...")}
            value={input ?? ""}
            onChange={(event) => onInputChange?.(event.target.value)}
            spellCheck={false}
            rows={embedded ? 4 : 5}
          />
          <TextArea
            label={t("expected", "預期輸出")}
            value={output ?? ""}
            onChange={(event) => onOutputChange?.(event.target.value)}
            spellCheck={false}
            rows={embedded ? 4 : 5}
          />
        </div>
      ) : (
        <div className={styles.values}>
          <CaseValue label={t("input", "輸入")} value={input ?? ""} />
          <CaseValue label={t("expected", "預期輸出")} value={output ?? ""} />
        </div>
      )}
    </div>
  );
};

export default TestCaseDetail;
