import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@popcornt/ui";
import { Spinner, Notice } from "@/shared/ui/kit";
import { useNavigate, useParams } from "react-router-dom";
import type { ActionLinkPreview, User } from "@/core/entities/auth.entity";
import type { ClassroomDetailDto } from "@/infrastructure/api/dto/classroom.dto";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useAuthLayoutMetadata } from "@/features/auth/contexts/AuthLayoutContext";
import {
  inspectActionLink,
  redeemActionLink,
} from "@/infrastructure/api/repositories/auth.repository";
import { notifyAuthSessionChanged } from "@/infrastructure/api/http.client";
import { mapClassroomDetailDto } from "@/infrastructure/mappers/classroom.mapper";
import { getAuthedLandingPath } from "@/features/auth/utils/onboarding";
import {
  PENDING_ACTIONS,
  storePendingAction,
  clearPendingAction,
} from "@/features/auth/pending-actions";

const ACTION_LINK_ACTION = PENDING_ACTIONS.find(
  (a) => a.key === "action_link"
)!;

const isAuthRedeemResponse = (
  value: unknown
): value is { data: { user: User } } => {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as { data?: { user?: User } }).data?.user
  );
};

const InviteLinkScreen = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { token: rawToken } = useParams<{ token: string }>();
  const token = (rawToken || "").trim();
  const { user, setUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState<ActionLinkPreview | null>(null);
  const autoRedeemAttemptedRef = useRef(false);

  const purpose = preview?.purpose;
  const title = !token
    ? t("auth.invitation.invalid")
    : success
    ? t("auth.invitation.completed")
    : purpose === "classroom_join"
    ? t("auth.invitation.classroom")
    : purpose === "teacher_activation"
    ? t("auth.invitation.teacher")
    : t("auth.invitation.generic");
  const status = preview?.status;
  const statusLabel =
    status === "pending" ||
    status === "expired" ||
    status === "consumed" ||
    status === "revoked"
      ? t(`auth.invitation.${status}`)
      : t("auth.invitation.unavailable");
  const metadata = useMemo(
    () => ({
      title,
      backTo: user ? "/classrooms" : "/login",
      backLabel: user
        ? t("auth.invitation.back")
        : t("auth.campusSso.backToLogin"),
    }),
    [title, user, t]
  );

  useAuthLayoutMetadata(metadata);

  useEffect(() => {
    if (!token) {
      clearPendingAction(ACTION_LINK_ACTION.storageKey);
      setLoading(false);
      setPreview(null);
      return;
    }
    storePendingAction(ACTION_LINK_ACTION.storageKey, token);

    let mounted = true;
    const loadPreview = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await inspectActionLink(token);
        if (!mounted) return;
        setPreview(response.data);
        if (response.data.status !== "pending") {
          clearPendingAction(ACTION_LINK_ACTION.storageKey);
        }
      } catch (err: unknown) {
        if (!mounted) return;
        setPreview(null);
        clearPendingAction(ACTION_LINK_ACTION.storageKey);
        setError(err instanceof Error ? err.message : "");
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadPreview();
    return () => {
      mounted = false;
    };
  }, [token]);

  useEffect(() => {
    if (!user && token && !loading && preview?.status === "pending") {
      navigate(`/login?action_link_token=${encodeURIComponent(token)}`, {
        replace: true,
      });
    }
  }, [navigate, preview?.status, token, user, loading]);

  const handleRedeem = useCallback(async () => {
    if (!token || !preview) return;
    setRedeeming(true);
    setError(null);
    try {
      const response = await redeemActionLink(token);
      clearPendingAction(ACTION_LINK_ACTION.storageKey);

      if (isAuthRedeemResponse(response)) {
        const nextUser = response.data.user;
        setUser(nextUser);
        notifyAuthSessionChanged();
        setSuccess(t("auth.invitation.completed"));
        window.location.href = getAuthedLandingPath(nextUser);
        return;
      }

      if (preview.purpose === "classroom_join") {
        const classroom = mapClassroomDetailDto(
          response.data as ClassroomDetailDto
        );
        navigate(`/classrooms/${classroom.id}`, { replace: true });
        return;
      }

      setSuccess(t("auth.invitation.completed"));
      navigate("/classrooms", { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "");
    } finally {
      setRedeeming(false);
    }
  }, [navigate, preview, setUser, t, token]);

  useEffect(() => {
    if (
      !user ||
      !token ||
      !preview ||
      preview.status !== "pending" ||
      !preview.can_redeem
    ) {
      autoRedeemAttemptedRef.current = false;
      return;
    }
    if (autoRedeemAttemptedRef.current) return;
    autoRedeemAttemptedRef.current = true;
    void handleRedeem();
  }, [handleRedeem, preview, token, user]);

  if (loading) return <Spinner label={t("auth.invitation.loading")} />;
  if (!token)
    return <Notice tone="danger" title={t("auth.invitation.missing")} />;
  if (!user && status === "pending")
    return <Spinner label={t("auth.invitation.redirecting")} />;
  return (
    <div className="edu-stack">
      {error !== null && (
        <Notice
          tone="danger"
          title={
            preview
              ? t("auth.invitation.failed")
              : t("auth.invitation.loadError")
          }
          description={error || undefined}
        />
      )}
      {preview && (
        <div className="edu-summary">
          {preview.target && (
            <div>
              <strong>{t("auth.invitation.target")}</strong>
              <p>{preview.target.name}</p>
            </div>
          )}
          <div>
            <strong>{t("auth.invitation.status")}</strong>
            <p>{statusLabel}</p>
          </div>
          {preview.expires_at && (
            <div>
              <strong>{t("auth.invitation.expires")}</strong>
              <time dateTime={preview.expires_at}>
                {new Date(preview.expires_at).toLocaleString(i18n.language)}
              </time>
            </div>
          )}
        </div>
      )}
      {user &&
        status === "pending" &&
        !success &&
        (redeeming ? (
          <Spinner label={t("auth.invitation.redeeming")} />
        ) : preview?.can_redeem ? (
          <Button fullWidth size="lg" onClick={handleRedeem}>
            {t("auth.invitation.retry")}
          </Button>
        ) : (
          <p className="edu-intro">{t("auth.invitation.denied")}</p>
        ))}
      {status === "consumed" && (
        <p className="edu-intro">{t("auth.invitation.usedNote")}</p>
      )}
      {status === "expired" && (
        <p className="edu-intro">{t("auth.invitation.expiredNote")}</p>
      )}
      {status === "revoked" && (
        <p className="edu-intro">{t("auth.invitation.revokedNote")}</p>
      )}
    </div>
  );
};
export default InviteLinkScreen;
