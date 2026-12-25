import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Checkmark, Close, Button } from "@popcornt/ui";
import { Notice } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useAuthLayoutMetadata } from "@/features/auth/contexts/AuthLayoutContext";
import {
  OAUTH_NEXT_STORAGE_KEY,
  clearPendingAction,
} from "@/features/auth/pending-actions";
import { httpClient } from "@/infrastructure/api/http.client";

/** The site or desktop app that receives the authorization, or null for an unusable address. */
function redirectDestination(uri: string | null): string | null {
  try {
    const { protocol, host } = new URL(uri ?? "");
    return /^https?:$/.test(protocol) ? host : `${protocol}//`;
  } catch {
    return null;
  }
}

export default function OAuthAuthorizeScreen() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientName = searchParams.get("client_name") || "QJudge OAuth Client";

  const clientId = searchParams.get("client_id");
  const redirectUri = searchParams.get("redirect_uri");
  const responseType = searchParams.get("response_type");
  const codeChallenge = searchParams.get("code_challenge");
  const codeChallengeMethod = searchParams.get("code_challenge_method");
  const state = searchParams.get("state");
  const scope = searchParams.get("scope") || "mcp";

  const destination = redirectDestination(redirectUri);

  const isValid =
    clientId &&
    destination &&
    responseType === "code" &&
    codeChallenge &&
    codeChallengeMethod;

  const metadata = useMemo(
    () => ({
      title: t("oauth.authorize.title"),
      subtitle: t("oauth.authorize.description", { clientName }),
    }),
    [clientName, t]
  );

  useAuthLayoutMetadata(metadata);

  // The request has resumed; a later sign-in in this tab must not repeat it.
  useEffect(() => clearPendingAction(OAUTH_NEXT_STORAGE_KEY), []);

  const submit = async (decision: { scope: string } | { deny: true }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await httpClient.post("/api/oauth/approve/", {
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: responseType,
        code_challenge: codeChallenge,
        code_challenge_method: codeChallengeMethod,
        state: state || undefined,
        ...decision,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.redirect_uri) {
        window.location.href = data.redirect_uri;
        return;
      }
      setError(data.error_description || data.error || "");
    } catch {
      setError("");
    }
    setLoading(false);
  };

  if (!isValid) {
    return (
      <div className="edu-stack">
        <Notice tone="danger" title={t("oauth.authorize.invalidRequest")} />
      </div>
    );
  }

  return (
    <div className="edu-stack">
      {user && (
        <dl className="edu-summary">
          <dt>{t("oauth.authorize.account")}</dt>
          <dd>
            {user.profile?.display_name && <b>{user.profile.display_name}</b>}
            <span>{user.email}</span>
          </dd>
        </dl>
      )}

      <div className="edu-summary">
        <strong>{t("oauth.authorize.destination")}</strong>
        <code>{destination}</code>
      </div>
      <div className="edu-summary">
        <strong>{t("oauth.authorize.scope")}</strong>
        <code>{scope === "mcp" ? "MCP" : scope}</code>
      </div>
      <p className="edu-intro">{t("oauth.authorize.grantNote")}</p>

      {error !== null && (
        <Notice
          tone="danger"
          title={t("oauth.authorize.error")}
          description={error || undefined}
        />
      )}

      <div className="edu-actions">
        <Button
          size="lg"
          fullWidth
          kind="secondary"
          onClick={() => submit({ deny: true })}
          disabled={loading}
          icon={<Close />}
        >
          {t("oauth.authorize.deny")}
        </Button>
        <Button
          size="lg"
          fullWidth
          kind="primary"
          onClick={() => submit({ scope })}
          disabled={loading}
          icon={<Checkmark />}
        >
          {loading ? t("oauth.authorize.loading") : t("oauth.authorize.allow")}
        </Button>
      </div>
    </div>
  );
}
