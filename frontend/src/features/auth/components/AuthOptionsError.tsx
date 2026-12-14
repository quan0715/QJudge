import { Button } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { PendingActionBanner } from "@/features/auth/pending-actions";

export function AuthOptionsError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="edu-stack">
      <PendingActionBanner />
      <div className="edu-stack" data-testid="auth-options-load-error">
        <p className="edu-error" role="alert">
          {t("auth.optionsUnavailable", "無法載入可用的登入方式，請重試。")}
        </p>
        <Button
          kind="secondary"
          fullWidth
          size="lg"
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
