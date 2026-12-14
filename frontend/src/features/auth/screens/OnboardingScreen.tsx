import { useState, useRef } from "react";
import {
  AvatarPortrait,
  avatarCharacters,
  Button,
  TextInput,
  Select,
  SegmentedChoice,
} from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { Notice } from "@/shared/ui/kit";
import { ArrowRight, ChevronLeft, ChevronRight } from "@carbon/icons-react";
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

const first: (typeof avatarCharacters)[number][] = ["sprout", "lunar", "dog", "whale", "pudding"];
const portraits = [
  ...first,
  ...avatarCharacters.filter((key) => !first.includes(key)),
];

function PortraitPicker({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (path: string | null) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  function scroll(direction: number) {
    const row = track.current;
    if (row) row.scrollBy({ left: direction * row.clientWidth * 0.85 });
  }
  function reveal(button: HTMLButtonElement) {
    button.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
  return (
    <fieldset className="edu-portraits" disabled={disabled}>
      <legend>{t("auth.onboarding.avatar", "頭像（選填）")}</legend>
      <div className="edu-portrait-controls">
        <button
          type="button"
          disabled={edges.start}
          aria-label={t("auth.onboarding.prev", "上一組頭像")}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft size={20} />
        </button>
        <button
          type="button"
          disabled={edges.end}
          aria-label={t("auth.onboarding.next", "下一組頭像")}
          onClick={() => scroll(1)}
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <div
        className="edu-portrait-track"
        ref={track}
        onScroll={(event) => {
          const row = event.currentTarget;
          setEdges({
            start: row.scrollLeft <= 1,
            end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1,
          });
        }}
      >
        {portraits.map((key, i) => {
          const path = "/avatars/" + key + ".svg";
          return (
            <button
              key={key}
              type="button"
              aria-label={t("auth.onboarding." + key, key)}
              aria-pressed={value === path}
              onKeyDown={(event) => {
                const target = (
                  {
                    ArrowLeft: i - 1,
                    ArrowRight: i + 1,
                    Home: 0,
                    End: portraits.length - 1,
                  } as Record<string, number>
                )[event.key];
                if (target === undefined) return;
                event.preventDefault();
                const button = track.current?.children[target] as
                  | HTMLButtonElement
                  | undefined;
                button?.focus();
              }}
              onFocus={(event) => reveal(event.currentTarget)}
              onClick={(event) => {
                reveal(event.currentTarget);
                onChange(value === path ? null : path);
              }}
            >
              <AvatarPortrait character={key} />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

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
            avatar_url: new URL(portrait, window.location.origin).href,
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
        value={portrait}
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
