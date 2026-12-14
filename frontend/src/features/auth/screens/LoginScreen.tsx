import { AuthOptionsError } from "@/features/auth/components/AuthOptionsError";
import { useState } from "react";
import { TextInput, Button } from "@popcornt/ui";
import { PasswordField } from "../components/PasswordField";

import { ArrowRight, Education } from "@carbon/icons-react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  getOAuthUrl,
  login,
} from "@/infrastructure/api/repositories/auth.repository";
import { notifyAuthSessionChanged } from "@/infrastructure/api/http.client";
import { useAuthOptions } from "@/features/auth/hooks";
import { getAuthedLandingPath } from "@/features/auth/utils/onboarding";
import { AuthProviderButton } from "@/features/auth/components/AuthProviderButton";
import { AuthProviderIcon } from "@/features/auth/components/AuthProviderIcon";
import {
  PendingActionBanner,
  usePendingActions,
} from "@/features/auth/pending-actions";

const PROVIDER_LOADING_SLOTS = Array.from({ length: 3 }, (_, index) => index);

const LoginPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { buildAuthLink } = usePendingActions();
  const {
    options,
    loading: authOptionsLoading,
    error: authOptionsError,
    retry: retryAuthOptions,
  } = useAuthOptions();
  const [continued, setContinued] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [oauthLoadingProvider, setOauthLoadingProvider] = useState<
    string | null
  >(null);
  const [error, setError] = useState("");
  const campusProviders = options.providers.filter(
    (provider) => provider.category === "campus"
  );
  const socialProviders = options.providers.filter(
    (provider) => provider.category === "social"
  );
  const hasExternalLogin =
    campusProviders.length > 0 || socialProviders.length > 0;
  const shouldShowProviderRow = authOptionsLoading || hasExternalLogin;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || loading) return;
    if (!continued) {
      setIdentifier(identifier.trim());
      setContinued(true);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await login({ identifier, password });
      if (response.data) {
        notifyAuthSessionChanged();
        window.location.href = getAuthedLandingPath(response.data.user);
      } else {
        setError(t("auth.login.failed"));
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : t("auth.login.invalidCredentials")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthLogin = async (provider: string) => {
    try {
      setOauthLoadingProvider(provider);
      setError("");
      const url = await getOAuthUrl(provider);
      window.location.assign(url);
    } catch {
      setError(t("auth.login.oauthFailed"));
      setOauthLoadingProvider(null);
    }
  };

  if (authOptionsError) return <AuthOptionsError onRetry={retryAuthOptions} />;

  return (
    <>
      <div className="edu-stack">
        <PendingActionBanner />
        {shouldShowProviderRow && (
          <div
            className="edu-stack"
            data-testid={
              authOptionsLoading ? "auth-provider-loading-row" : undefined
            }
            aria-hidden={authOptionsLoading ? "true" : undefined}
          >
            {authOptionsLoading ? (
              PROVIDER_LOADING_SLOTS.map((slot) => (
                <span
                  key={slot}
                  className="edu-placeholder"
                  data-testid="auth-provider-loading-slot"
                />
              ))
            ) : (
              <>
                {socialProviders.map((provider) => (
                  <AuthProviderButton
                    key={provider.key}
                    label={provider.display_name || provider.key}
                    onClick={() => handleOAuthLogin(provider.key)}
                    disabled={
                      loading ||
                      (oauthLoadingProvider !== null &&
                        oauthLoadingProvider !== provider.key)
                    }
                    loading={oauthLoadingProvider === provider.key}
                    icon={<AuthProviderIcon provider={provider} />}
                  />
                ))}
                {campusProviders.length > 0 && (
                  <AuthProviderButton
                    label={t("auth.login.schoolAuth", "學校認證")}
                    onClick={() => navigate(buildAuthLink("/login/campus-sso"))}
                    disabled={loading || oauthLoadingProvider !== null}
                    icon={
                      <Education size={20} className="auth-oauth-btn__icon" />
                    }
                  />
                )}
              </>
            )}
          </div>
        )}

        {!options.password_enabled && error && (
          <p role="alert" className="edu-error" data-testid="auth-form-error">
            {error}
          </p>
        )}

        {hasExternalLogin && options.password_enabled && (
          <div className="edu-divider">
            <span>{t("auth.login.emailDivider", "或使用帳號密碼登入")}</span>
          </div>
        )}

        {options.password_enabled && (
          <form
            id="auth-login-form"
            onSubmit={handleLogin}
            className="edu-stack"
            data-testid="auth-login-form"
          >
            <TextInput
              size="lg"
              id="email"
              data-testid="auth-login-email"
              label={t("auth.login.email", "Email / Username")}
              placeholder={t("auth.login.emailPlaceholder", "信箱或使用者名稱")}
              value={identifier}
              autoComplete="username"
              readOnly={loading}
              name="username"
              pattern=".*\S.*"
              onChange={(e) => {
                setIdentifier(e.target.value);
                setContinued(false);
                setPassword("");
                setError("");
              }}
              required
            />

            {continued && (
              <PasswordField
                autoFocus
                readOnly={loading}
                name="password"
                autoComplete="current-password"
                id="password"
                data-testid="auth-login-password"
                label={t("auth.login.password", "密碼")}
                placeholder={t("auth.login.passwordPlaceholder", "密碼")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}

            {options.password_enabled && (
              <Link to="/forgot-password">
                {t("auth.passwordReset.requestTitle")}
              </Link>
            )}

            {error && (
              <p
                role="alert"
                className="edu-error"
                data-testid="auth-form-error"
              >
                {error}
              </p>
            )}

            <div className="edu-actions">
              <Button
                loading={loading}
                disabled={loading}
                size="lg"
                fullWidth
                kind="primary"
                type="submit"
                data-testid="auth-login-submit"
                iconPosition="after"
                icon={<ArrowRight />}
              >
                {continued
                  ? t("auth.login.submit", "登入")
                  : t("auth.login.continue", "繼續")}
              </Button>
            </div>
          </form>
        )}
      </div>

      <div className="edu-footer">
        <p>
          {t("auth.login.noAccount", "還沒有帳號？")}{" "}
          <Link
            to={buildAuthLink("/register")}
            className="edu-link"
            data-testid="auth-login-nav-register"
          >
            {t("auth.login.registerNow", "建立帳號")}
          </Link>
        </p>
      </div>
    </>
  );
};

export default LoginPage;
