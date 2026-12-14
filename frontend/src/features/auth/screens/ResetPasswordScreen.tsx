import { useState } from "react";
import { Button } from "@popcornt/ui";
import { PasswordField } from "../components/PasswordField";
import { Notice } from "@/shared/ui/kit";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import { completePasswordReset } from "@/infrastructure/api/repositories/auth.repository";
import { clearAuthStorage } from "@/infrastructure/api/http.client";

const ResetPasswordScreen = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.hash.slice(1));
  const uid = params.get("uid") || "";
  const token = params.get("token") || "";
  return <ResetPasswordForm key={`${uid}:${token}`} uid={uid} token={token} />;
};

const ResetPasswordForm = ({ uid, token }: { uid: string; token: string }) => {
  const { t } = useTranslation("common");
  const { setUser } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  // Shape check only (base64 user id, Django "<timestamp>-<hmac>" token); the API validates the link.
  const validToken =
    /^[A-Za-z0-9_-]+$/.test(uid) && /^[0-9a-z]+-[0-9a-f]+$/.test(token);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading || !validToken) return;
    if (password !== confirmation) {
      setError(t("auth.passwordReset.mismatch"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      await completePasswordReset(uid, token, password, confirmation);
      clearAuthStorage();
      setUser(null);
      setPassword("");
      setConfirmation("");
      setDone(true);
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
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
      {done ? (
        <Notice
          tone="success"
          title={t("auth.passwordReset.completed")}
          description={t("auth.passwordReset.loginAgain")}
        />
      ) : !validToken ? (
        <p className="edu-error" role="alert">
          {t("auth.passwordReset.invalidLink")}
        </p>
      ) : (
        <form className="edu-stack" onSubmit={submit}>
          <PasswordField
            id="reset-password"
            label={t("auth.passwordReset.password")}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            maxLength={128}
          />
          <PasswordField
            id="reset-confirmation"
            label={t("auth.passwordReset.confirmation")}
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
            maxLength={128}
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
              : t("auth.passwordReset.reset")}
          </Button>
        </form>
      )}
      <div className="edu-footer edu-stack">
        {!done && (
          <Link className="edu-link" to="/forgot-password">
            {t("auth.passwordReset.requestAnother")}
          </Link>
        )}
        <Link className="edu-link" to="/login">
          {t("auth.passwordReset.backToLogin")}
        </Link>
      </div>
    </>
  );
};

export default ResetPasswordScreen;
