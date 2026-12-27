import { useTranslation } from "react-i18next";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import styles from "./QuestionWorkbench.module.scss";
import { SaveStatus } from "@popcornt/ui";

export function EditSaveStatus({ status }: { status: ToolbarSaveStatus }) {
  const { t } = useTranslation("contest");
  if (status === "idle") return null;

  const text =
    status === "saving"
      ? t("examWorkspace.publish.saving", "儲存中…")
      : status === "saved"
        ? t("examWorkspace.publish.saved", "已儲存")
        : t("answering.status.error", "儲存失敗");

  return <SaveStatus className={styles.saveStatus} state={status} label={<span className={styles.saveLabel} title={text}>{text}</span>} />;
}
