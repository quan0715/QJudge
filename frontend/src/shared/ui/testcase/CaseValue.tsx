import { useTranslation } from "react-i18next";
import { Checkmark, Copy, Locked } from "@carbon/icons-react";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button, Tooltip } from "@/shared/ui/kit";
import styles from "./CaseValue.module.scss";

export function HiddenCaseNotice() {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  return (
    <div className={styles.notice}>
      <Locked size={24} aria-hidden="true" />
      <h4>{t("hiddenTitle", "隱藏測資")}</h4>
      <p>{t("hiddenCase", "此筆測資的輸入與輸出不公開。")}</p>
    </div>
  );
}

export function CaseValue({ label, value }: { label: string; value: string }) {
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
