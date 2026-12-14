import { useState } from "react";
import { Button, TextInput } from "@popcornt/ui";
import { Spinner, Notice } from "@/shared/ui/kit";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuthOptions } from "../hooks/useAuthOptions";
import { requestPasswordReset } from "@/infrastructure/api/repositories/auth.repository";

const ForgotPasswordScreen = () => {
  const { t } = useTranslation("common");
  const {
    options,
    loading: optionsLoading,
    error: optionsError,
    retry,
  } = useAuthOptions();
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading || !options.password_reset_enabled) return;
    setLoading(true);
    setError("");
    try {
      await requestPasswordReset(identifier.trim());
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("auth.passwordReset.failed"),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {optionsLoading ? (
        <Spinner label={t("auth.passwordReset.loading")} />
      ) : optionsError ? (
        <Button kind="secondary" type="button" onClick={retry}>
          {t("auth.passwordReset.retry")}
        </Button>
      ) : !options.password_reset_enabled ? (
        <p role="status">{t("auth.passwordReset.disabled")}</p>
      ) : sent ? (
        <Notice
          tone="success"
          title={t("auth.passwordReset.requested")}
          description={t("auth.passwordReset.genericMessage")}
        />
      ) : (
        <form className="edu-stack" onSubmit={submit}>
          <TextInput
            size="lg"
            id="reset-identifier"
            label={t("auth.passwordReset.identifier")}
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            required
            maxLength={254}
          />
          {error && (
            <p className="edu-error" role="alert">
              {error}
            </p>
          )}
          <Button
            kind="primary"
            fullWidth
            size="lg"
            type="submit"
            disabled={loading}
          >
            {loading
              ? t("auth.passwordReset.loading")
              : t("auth.passwordReset.send")}
          </Button>
        </form>
      )}
      <div className="edu-footer">
        <Link className="edu-link" to="/login">
          {t("auth.passwordReset.backToLogin")}
        </Link>
      </div>
    </>
  );
};

export default ForgotPasswordScreen;
