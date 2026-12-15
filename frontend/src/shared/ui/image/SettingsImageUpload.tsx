import { useRef, useState } from "react";
import { Button, ImageUpload, TextInput } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import DOMPurify from "dompurify";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import styles from "./SettingsImageUpload.module.scss";

const normalizeRemoteImageUrl = (value: string): string | null => {
  try {
    const sanitizedValue = DOMPurify.sanitize(value, {
      ALLOWED_TAGS: [],
      ALLOWED_ATTR: [],
    });
    const parsed = new URL(sanitizedValue.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
};

interface SettingsImageUploadProps {
  shape: "circle" | "cover";
  value: string;
  alt: string;
  disabled: boolean;
  error?: string;
  onSave: (input: File | string | null) => Promise<boolean>;
}

export function SettingsImageUpload({ shape, value, alt, disabled, error, onSave }: SettingsImageUploadProps) {
  const { t } = useTranslation("common");
  const { theme } = useTheme();
  const details = useRef<HTMLDetailsElement>(null);
  const [url, setUrl] = useState("");
  const normalized = normalizeRemoteImageUrl(url);
  const avatar = shape === "circle";

  async function save(input: File | string | null) {
    if (disabled || !(await onSave(input))) return;
    setUrl("");
    if (details.current) details.current.open = false;
  }

  return (
    <div className={styles.field} data-product="edu" data-theme={theme === "g100" || theme === "g90" ? "dark" : "light"}>
      <ImageUpload
        shape={shape}
        value={value || null}
        alt={alt}
        label={avatar ? t("preferences.avatarUpload", "上傳頭像") : t("imageUpload.cover", "上傳封面")}
        replaceLabel={avatar ? t("imageUpload.replaceAvatar") : t("imageUpload.replaceCover")}
        removeLabel={avatar ? t("preferences.avatarRemove", "移除頭像") : t("questionBank.removeCover", "移除封面")}
        hint="PNG / JPG / WebP · 5 MB"
        maxSize={5 * 1024 * 1024}
        invalidLabel={t("imageUpload.invalid")}
        tooLargeLabel={t("imageUpload.large")}
        disabled={disabled}
        error={error}
        onChange={save}
      />
      <details ref={details}>
        <summary>{t("imageUpload.link")}</summary>
        <div className={styles.url}>
          <TextInput
            label={t("imageUpload.link")}
            hideLabel
            type="url"
            placeholder="https://example.com/image.jpg"
            value={url}
            disabled={disabled}
            onChange={event => setUrl(event.target.value)}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (normalized) void save(normalized);
            }}
          />
          <Button type="button" disabled={disabled || !normalized} onClick={() => normalized && void save(normalized)}>
            {t("imageUpload.apply")}
          </Button>
        </div>
      </details>
    </div>
  );
}
