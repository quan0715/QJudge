import { useTranslation } from "react-i18next";
import { Spinner, StatusIndicator } from "@/shared/ui/kit";

interface GlobalSaveIndicatorProps {
  status: "idle" | "saving" | "saved" | "error";
}

/**
 * Minimal auto-save status indicator shown at the top of a settings panel.
 */
export const GlobalSaveIndicator = ({ status }: GlobalSaveIndicatorProps) => {
  const { t } = useTranslation("common");

  if (status === "idle") return null;

  return (
    <div role="status" style={{ display: "flex", justifyContent: "flex-end", padding: "0 0 0.5rem" }}>
      {status === "saving" && (
        <Spinner label={t("message.saving", "儲存中…")} />
      )}
      {status === "saved" && (
        <StatusIndicator tone="success">{t("message.saved", "已儲存")}</StatusIndicator>
      )}
      {status === "error" && (
        <StatusIndicator tone="danger">{t("message.saveFailed", "儲存失敗")}</StatusIndicator>
      )}
    </div>
  );
};
