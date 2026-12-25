import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button, Checkmark, Edit } from "@popcornt/ui";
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
  editor: Editor = MarkdownInput,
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
  editor?: typeof MarkdownInput;
}) {
  const { t } = useTranslation("contest");
  const [source, setSource] = useState(false);

  const host = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number | null>(null);
  const switchMode = (next: boolean) => {
    previousHeight.current = host.current?.getBoundingClientRect().height ?? null;
    setSource(next);
  };

  useLayoutEffect(() => {
    const node = host.current;
    const from = previousHeight.current;
    if (!node || from === null) return;
    previousHeight.current = null;
    const target = node.querySelector<HTMLElement>(source ? "textarea" : '[role="button"]');
    target?.focus({ preventScroll: true });
    if (!node.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const height = node.getBoundingClientRect().height;
    const animation = node.animate(
      [{ height: `${from}px`, overflow: "clip" }, { height: `${height}px`, overflow: "clip" }],
      { duration: 160, easing: "ease-out" },
    );
    return () => animation.cancel();
  }, [source]);

  if (source && !disabled) {
    return (
      <div ref={host} className={styles.markdownSource}>
        <Editor
          toolbarAction={
            <Button kind="ghost" size="sm"
              type="button"
              className={styles.markdownActionBtn}
              title={t("workbench.edit.doneEditing", "完成排版")}
              aria-label={t("workbench.edit.renderMarkdown", "顯示排版：{{label}}", { label: labelText })}
              onClick={() => switchMode(false)}
            >
              <Checkmark size={16} aria-hidden="true" />
              <span>{t("workbench.edit.doneEditing", "完成排版")}</span>
            </Button>
          }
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
      ref={host}
      className={[styles.markdownSurface, !disabled ? styles.markdownEditable : "", flat ? styles.markdownFlat : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        className={styles.markdownRendered}
        role={disabled ? undefined : "button"}
        tabIndex={disabled ? undefined : 0}
        aria-describedby={disabled ? undefined : id + "-preview"}
        title={disabled ? undefined : t("workbench.edit.clickToEdit", "點擊編輯")}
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
                switchMode(true);
              }
        }
        onKeyDown={
          disabled
            ? undefined
            : (event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  switchMode(true);
                }
              }
        }
      >
        <div id={id + "-preview"} className={styles.markdownPreview}>
          {value.trim() ? (
            <MarkdownRenderer className={styles.markdownContent} enableMath enableHighlight>
              {value}
            </MarkdownRenderer>
          ) : (
            <span className={styles.markdownEmpty}>{placeholder ?? "—"}</span>
          )}
          {invalid && <p className={styles.markdownInvalid}>{invalidText}</p>}
        </div>
        {suffix}
        {!disabled && <Edit className={styles.editIcon} size={15} aria-hidden="true" />}
      </div>
    </div>
  );
}
