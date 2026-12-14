import { lazy, Suspense } from "react";
import { Spinner } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";

import { useSettingsDialog } from "@/features/auth/contexts/SettingsDialogContext";

const SettingsDialog = lazy(() => import("./SettingsDialog"));

export default function SettingsDialogHost() {
  const { t } = useTranslation("common");
  const { isOpen } = useSettingsDialog();

  if (!isOpen) return null;

  return (
    <Suspense
      fallback={
        <Spinner label={t("message.loading")} size="lg" overlay />
      }
    >
      <SettingsDialog />
    </Suspense>
  );
}
