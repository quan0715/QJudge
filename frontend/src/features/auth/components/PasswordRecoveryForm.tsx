import type { FormEventHandler, ReactNode } from "react";
import { Button } from "@popcornt/ui";
import { useTranslation } from "react-i18next";

type Props = {
  children: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
  loading: boolean;
  error: string;
  submitLabel: string;
};

export function PasswordRecoveryForm({ children, onSubmit, loading, error, submitLabel }: Props) {
  const { t } = useTranslation("common");
  return (
    <form className="edu-stack" onSubmit={onSubmit}>
      {children}
      {error && <p className="edu-error" role="alert">{error}</p>}
      <Button kind="primary" fullWidth size="lg" type="submit" disabled={loading}>
        {loading ? t("auth.passwordReset.loading") : submitLabel}
      </Button>
    </form>
  );
}
