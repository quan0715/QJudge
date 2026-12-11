import { useState, type ReactNode } from "react";
import { Checkmark, Edit } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { MarkdownInput } from "@/shared/ui/markdown";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./ClickToEditMarkdown.module.scss";

export default function ClickToEditMarkdown({
  id,
  labelText,
  value,
  onChange,
  disabled = false,
  invalid,
  invalidText,
  suffix,
  placeholder,
  minHeight = "128px",
  flat = false,
}: {
  id: string;
  labelText: string;
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
  invalid?: boolean;
  invalidText?: string;
  suffix?: ReactNode;
  placeholder?: string;
  minHeight?: string;
  /** Drop the hover box, e.g. inside an option row. */
  flat?: boolean;
}) {
  const { t } = useTranslation("contest");
  const [source, setSource] = useState(false);

  if (source && !disabled) {
    return (
      <div className={styles.markdownSource}>
        <div className={styles.markdownSourceBar}>
          <button
            type="button"
            className={styles.markdownActionBtn}
            aria-label={t("workbench.edit.renderMarkdown", "顯示排版：{{label}}", {
              label: labelText,
            })}
            aria-pressed
            onClick={() => setSource(false)}
          >
            <Checkmark size={13} aria-hidden="true" />
            <span>{t("workbench.edit.doneEditing", "完成排版")}</span>
          </button>
        </div>
        {/* The laid-out text is this field's preview, so the box needs no switch of its own. */}
        <MarkdownInput
          id={id}
          label={labelText}
          hideLabel
          preview={false}
          value={value}
          onChange={onChange}
          rows={Math.max(2, Math.round(parseInt(minHeight, 10) / 24) || 5)}
          error={invalid ? invalidText : undefined}
        />
      </div>
    );
  }

  return (
    <div
      className={[styles.markdownSurface, !disabled ? styles.markdownEditable : "", flat ? styles.markdownFlat : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {!disabled && (
        <div className={styles.markdownToggle}>
          <button
            type="button"
            className={styles.markdownActionBtn}
            aria-label={t("workbench.edit.sourceMarkdown", "編輯文字：{{label}}", {
              label: labelText,
            })}
            aria-pressed={false}
            onClick={() => setSource(true)}
          >
            <Edit size={13} aria-hidden="true" />
            <span>{t("workbench.edit.clickToEdit", "點擊編輯")}</span>
          </button>
        </div>
      )}
      <div
        className={styles.markdownRendered}
        role={disabled ? undefined : "button"}
        tabIndex={disabled ? undefined : 0}
        aria-label={
          disabled
            ? undefined
            : t("workbench.edit.sourceMarkdown", "編輯文字：{{label}}", { label: labelText })
        }
        onClick={
          disabled
            ? undefined
            : (event) => {
                if ((event.target as HTMLElement).closest("a, button, input")) return;
                setSource(true);
              }
        }
        onKeyDown={
          disabled
            ? undefined
            : (event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSource(true);
                }
              }
        }
      >
        <div className={suffix ? styles.markdownWithSuffix : undefined}>
          {value.trim() ? (
            <MarkdownRenderer className={styles.markdownContent} enableMath enableHighlight>
              {value}
            </MarkdownRenderer>
          ) : (
            <span className={styles.markdownEmpty}>{placeholder ?? "—"}</span>
          )}
          {suffix}
        </div>
        {invalid && <p className={styles.markdownInvalid}>{invalidText}</p>}
      </div>
    </div>
  );
}
