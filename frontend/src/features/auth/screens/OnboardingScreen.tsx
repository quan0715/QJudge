import { useState } from "react";
import {
  ArrowRight,
  Button,
  TextInput,
  Select,
  SegmentedChoice,
} from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { Notice } from "@/shared/ui/kit";
import { PortraitPicker } from "@/shared/ui/avatar/PortraitPicker";
import { useNavigate } from "react-router-dom";
import type { User } from "@/core/entities/auth.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { useContentLanguage } from "@/shared/contexts/ContentLanguageContext";
import { updatePreferences } from "@/infrastructure/api/repositories/user.repository";
import { getAuthedLandingPath } from "@/features/auth/utils/onboarding";
import { notifyAuthSessionChanged } from "@/infrastructure/api/http.client";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/i18n/languages";
import type { ThemePreference } from "@/core/entities/auth.entity";

const OnboardingScreen = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const { setPreference, preference } = useTheme();
  const { setContentLanguage, contentLanguage } = useContentLanguage();
  const [displayName, setDisplayName] = useState(
    user?.profile?.display_name ?? ""
  );
  const [portrait, setPortrait] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || loading) return;

    const trimmedDisplayName = displayName.trim();
    if (!trimmedDisplayName) {
      setError(t("auth.onboarding.required", "請先填寫顯示名稱"));
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await updatePreferences({
        profile: {
          display_name: trimmedDisplayName,
          ...(portrait && {
            avatar_url: portrait,
          }),
        },
        preferences: {
          preferred_language: contentLanguage,
          preferred_theme: preference,
        },
        onboarding_completed_at: new Date().toISOString(),
      });

      const preferences = response.data;

      const nextUser: User = {
        ...user,
        profile: preferences.profile,
        onboarding_completed_at: preferences.onboarding_completed_at,
      };

      setPreference(preferences.preferences.preferred_theme);
      setContentLanguage(
        preferences.preferences.preferred_language as SupportedLanguage
      );
      setUser(nextUser);
      notifyAuthSessionChanged();
      navigate(getAuthedLandingPath(nextUser), { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t("auth.onboarding.error", "設定失敗")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="edu-stack">
      <PortraitPicker
        label={t("auth.onboarding.avatar", "頭像（選填）")}
        value={portrait}
        onClear={() => setPortrait(null)}
        onChange={setPortrait}
        disabled={loading}
      />
      <TextInput
        size="lg"
        id="onboarding-display-name"
        autoComplete="nickname"
        maxLength={50}
        label={t("auth.onboarding.name", "顯示名稱")}
        placeholder={t("auth.onboarding.placeholder", "輸入暱稱")}
        value={displayName}
        readOnly={loading}
        onChange={(event) => setDisplayName(event.target.value)}
        required
      />
      <Select
        label={t("language.title", "語言")}
        value={contentLanguage}
        onChange={setContentLanguage}
        disabled={loading}
        options={SUPPORTED_LANGUAGES.map(({ id, label }) => ({
          value: id,
          label,
        }))}
      />
      <fieldset className="edu-theme" disabled={loading}>
        <legend>{t("theme.title", "主題")}</legend>
        <SegmentedChoice<ThemePreference>
          label={t("theme.title", "主題")}
          value={preference}
          onChange={setPreference}
          options={[
            { value: "light", label: t("theme.light", "淺色") },
            { value: "dark", label: t("theme.dark", "深色") },
            { value: "system", label: t("theme.system", "跟隨系統") },
          ]}
        />
      </fieldset>
      {error && <Notice tone="danger" title={error} />}
      <Button
        kind="primary"
        size="lg"
        fullWidth
        loading={loading}
        disabled={loading}
        type="submit"
        iconPosition="after"
        icon={<ArrowRight />}
      >
        {t("auth.onboarding.start", "開始使用")}
      </Button>
    </form>
  );
};
export default OnboardingScreen;
