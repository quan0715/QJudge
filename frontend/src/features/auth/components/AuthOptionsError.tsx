import { Button } from "@carbon/react";
import { useTranslation } from "react-i18next";
import { PendingActionBanner } from "@/features/auth/pending-actions";

export function AuthOptionsError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="auth-form">
      <PendingActionBanner />
      <div className="auth-options-error" data-testid="auth-options-load-error">
        <p className="auth-error" role="alert">
          {t("auth.optionsUnavailable", "無法載入可用的登入方式，請重試。")}
        </p>
        <Button
          kind="tertiary"
          type="button"
          onClick={onRetry}
          data-testid="auth-options-retry"
        >
          {t("common.retry", "重試")}
        </Button>
      </div>
    </div>
  );
}
