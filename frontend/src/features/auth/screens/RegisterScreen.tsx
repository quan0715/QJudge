import { AuthOptionsError } from "@/features/auth/components/AuthOptionsError";
import { EnvelopeError } from "@/infrastructure/api/envelope";
import { useState } from "react";
import { TextInput, Button } from "@popcornt/ui";
import { PasswordField } from "../components/PasswordField";

import { ArrowRight, Education } from "@carbon/icons-react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { AuthProviderOption } from "@/core/entities/auth.entity";
import {
  getOAuthUrl,
  register,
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

type FieldErrors = Record<string, string[]>;

const RegisterPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { buildAuthLink } = usePendingActions();
  const {
    options,
    error: authOptionsError,
    retry: retryAuthOptions,
  } = useAuthOptions();
  const [continued, setContinued] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [providerLoading, setProviderLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const registrationProviders = options.providers;
  const socialRegistrationProviders = registrationProviders.filter(
    (provider) => provider.category === "social"
  );
  const hasCampusRegistrationProviders = registrationProviders.some(
    (provider) => provider.category === "campus"
  );

  const getRegistrationProviderLabel = (
    provider: AuthProviderOption
  ): string => {
    return provider.display_name || provider.key;
  };
  const hasRegistrationProviders =
    socialRegistrationProviders.length > 0 || hasCampusRegistrationProviders;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !email.trim()) return;
    if (!continued) {
      setContinued(true);
      return;
    }
    if (password.length < 8) {
      setFieldErrors({
        password: [
          t("auth.register.passwordTooShort", "密碼至少需要 8 個字元"),
        ],
      });
      return;
    }

    setLoading(true);
    setError("");
    setFieldErrors({});

    try {
      const response = await register({
        email: email.trim(),
        password,
      });
      if (response.data) {
        notifyAuthSessionChanged();
        window.location.href = getAuthedLandingPath(response.data.user);
      } else {
        setError(t("auth.register.failed"));
      }
    } catch (err: unknown) {
      if (err instanceof EnvelopeError) {
        const fields: Record<string, string[]> = {};
        for (const item of err.errors) {
          if (item.field) (fields[item.field] ??= []).push(item.message);
        }
        setFieldErrors(fields);
        setError(err.message);
      } else {
        setError(t("auth.register.failedRetry"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleProviderRegister = async (provider: AuthProviderOption) => {
    try {
      setProviderLoading(provider.key);
      setError("");
      const url = await getOAuthUrl(provider.key);
      window.location.assign(url);
    } catch {
      setError(t("auth.login.oauthFailed", "無法啟動登入流程"));
      setProviderLoading(null);
    }
  };

  if (authOptionsError) return <AuthOptionsError onRetry={retryAuthOptions} />;

  return (
    <>
      <div className="edu-stack">
        <PendingActionBanner />
        {!continued && hasRegistrationProviders && (
          <div className="edu-stack">
            {socialRegistrationProviders.map((provider) => (
              <AuthProviderButton
                key={provider.key}
                label={getRegistrationProviderLabel(provider)}
                onClick={() => handleProviderRegister(provider)}
                disabled={
                  loading ||
                  (providerLoading !== null && providerLoading !== provider.key)
                }
                loading={providerLoading === provider.key}
                icon={<AuthProviderIcon provider={provider} />}
              />
            ))}
            {hasCampusRegistrationProviders && (
              <AuthProviderButton
                label={t("auth.login.schoolAuth", "學校認證")}
                onClick={() => navigate(buildAuthLink("/register/campus-sso"))}
                disabled={loading || providerLoading !== null}
                icon={<Education size={20} className="auth-oauth-btn__icon" />}
              />
            )}
          </div>
        )}

        {!continued && hasRegistrationProviders && options.password_enabled && (
          <div className="edu-divider">
            <span>
              {t("auth.register.emailDivider", "或使用帳號密碼建立帳號")}
            </span>
          </div>
        )}

        {options.password_enabled && (
          <form
            id="auth-register-form"
            onSubmit={handleRegister}
            className="edu-stack"
            data-testid="auth-register-form"
          >
            <TextInput
              size="lg"
              id="email"
              name="email"
              autoComplete="email"
              value={email}
              readOnly={loading}
              required
              error={fieldErrors.email?.join("、")}
              onChange={(e) => {
                setEmail(e.target.value);
                setContinued(false);
                setPassword("");
                setFieldErrors({});
                setError("");
              }}
              data-testid="auth-register-email"
              type="email"
              label={t("auth.register.email")}
              placeholder={t("auth.register.emailPlaceholder")}
            />
            {continued && (
              <>
                <PasswordField
                  autoFocus
                  autoComplete="new-password"
                  id="password"
                  name="password"
                  readOnly={loading}
                  required
                  value={password}
                  error={fieldErrors.password?.join("、")}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors({});
                    setError("");
                  }}
                  data-testid="auth-register-password"
                  label={t("auth.register.password")}
                  placeholder={t("auth.register.passwordPlaceholder")}
                  aria-describedby="password-help"
                />
                <small id="password-help">
                  {t(
                    "auth.register.passwordHelper",
                    "至少 8 個字元，不能是純數字或常見密碼"
                  )}
                </small>
              </>
            )}
            <div className="edu-actions">
              <Button
                loading={loading}
                disabled={loading}
                size="lg"
                fullWidth
                kind="primary"
                type="submit"
                data-testid="auth-register-submit"
                iconPosition="after"
                icon={<ArrowRight />}
              >
                {continued
                  ? t("auth.register.emailSubmit", "建立帳號")
                  : t("auth.login.continue", "繼續")}
              </Button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="edu-error" data-testid="auth-form-error">
            {error}
          </p>
        )}
      </div>

      <div className="edu-footer">
        <p>
          {t("auth.register.hasAccount")}{" "}
          <Link
            to={buildAuthLink("/login")}
            className="edu-link"
            data-testid="auth-register-nav-login"
          >
            {t("auth.register.loginNow")}
          </Link>
        </p>
      </div>
    </>
  );
};

export default RegisterPage;
