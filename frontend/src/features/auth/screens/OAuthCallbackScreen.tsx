import { useEffect, useState, useMemo, useRef } from "react";
import { useSearchParams, useParams } from "react-router-dom";
import { Spinner } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { oauthCallback } from "@/infrastructure/api/repositories/auth.repository";
import { notifyAuthSessionChanged } from "@/infrastructure/api/http.client";
import { useAuthLayoutMetadata } from "../contexts/AuthLayoutContext";
import { getAuthedLandingPath } from "@/features/auth/utils/onboarding";

type CallbackState = "loading" | "error";

const OAuthCallbackPage = () => {
  const { t } = useTranslation();
  const { provider = "nycu" } = useParams<{ provider: string }>();
  const [searchParams] = useSearchParams();
  const code = searchParams.get("code");
  const oauthState = searchParams.get("state") || "";
  const errorParam = searchParams.get("error");
  const initialError = errorParam
    ? t(
        errorParam === "access_denied"
          ? "auth.callback.cancelled"
          : "auth.callback.failed",
      )
    : !code
      ? t("auth.callback.noCode")
      : "";

  const [failed, setFailed] = useState(false);
  const error = initialError || (failed ? t("auth.callback.failed") : "");
  const state: CallbackState = error ? "error" : "loading";
  const callbackStarted = useRef(false);

  // Dynamic header metadata
  const metadata = useMemo(() => {
    if (state === "loading") {
      return {
        title: t("auth.callback.loading"),
      };
    }
    return {
      title: t("auth.callback.errorTitle", "登入失敗"),
      backTo: "/login",
    };
  }, [state, t]);

  useAuthLayoutMetadata(metadata);

  useEffect(() => {
    if (initialError || !code || callbackStarted.current) return;
    callbackStarted.current = true;

    const handleCallback = async () => {
      try {
        const response = await oauthCallback(provider, code, oauthState);

        if (response.data) {
          notifyAuthSessionChanged();
          const nextPath = getAuthedLandingPath(response.data.user);

          window.location.replace(nextPath);
        } else {
          setFailed(true);
        }
      } catch {
        setFailed(true);
      }
    };

    handleCallback();
  }, [code, oauthState, initialError, provider]);

  return state === "loading" ? (
    <Spinner label={t("auth.callback.loading")} />
  ) : (
    <p className="edu-error" role="alert">
      {error}
    </p>
  );
};
export default OAuthCallbackPage;
