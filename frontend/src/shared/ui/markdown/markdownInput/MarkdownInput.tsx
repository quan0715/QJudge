import { useLayoutEffect, useRef, useState, type ReactNode, type ClipboardEvent, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { type UiIcon } from "@popcornt/ui";
import { MarkdownCode as Code, ListBulleted, Image, Heading, Link, ListNumbered, Quotes, TextBold, TextItalic } from "@/shared/ui/kit/FormatIcons";
import { Tabs, TextArea, type TabItem } from "@/shared/ui/kit";
import MarkdownRenderer from "../MarkdownRenderer";
import { useMarkdownImageUpload } from "../MarkdownImageUploadContext";
import { applyMarkdownFormat, insertMarkdown, type MarkdownFormat, type MarkdownSelection } from "./markdownFormat";
import styles from "./MarkdownInput.module.scss";

type Mode = "edit" | "preview";

const FORMATS: { format: MarkdownFormat; icon: UiIcon; label: string }[] = [
  { format: "heading", icon: Heading, label: "標題" },
  { format: "bold", icon: TextBold, label: "粗體" },
  { format: "italic", icon: TextItalic, label: "斜體" },
  { format: "link", icon: Link, label: "連結" },
  { format: "bulletList", icon: ListBulleted, label: "項目清單" },
  { format: "numberedList", icon: ListNumbered, label: "編號清單" },
  { format: "quote", icon: Quotes, label: "引用" },
  { format: "code", icon: Code, label: "程式碼區塊" },
];

type MarkdownInputProps = {
  /** Names the box; shown beside the toolbar unless `hideLabel`, when a label around the field already says it. */
  label: string;
  hideLabel?: boolean;
  id?: string;
  value: string;
  onChange(value: string): void;
  onBlur?(): void;
  rows?: number;
  placeholder?: string;
  error?: string;
  /** Leave out the edit/preview switch where the text is already shown laid out elsewhere. */
  preview?: boolean;
  /** Puts the cursor in the box on arrival, for a box opened by the user's own click. */
  autoFocus?: boolean;
  toolbarAction?: ReactNode;
};

/**
 * Markdown written in a plain box, with formats a click away and a preview that reads as it will be shown.
 * Images can be picked, pasted or dropped wherever the app provides an upload.
 */
export function MarkdownInput({ label, hideLabel, id, value, onChange, onBlur, rows = 8, placeholder, error, preview = true, autoFocus, toolbarAction }: MarkdownInputProps) {
  const { t } = useTranslation("common");
  const k = (key: string, fallback: string) => t("markdownInput." + key, fallback);
  const uploadImage = useMarkdownImageUpload();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ value, onChange });
  const pickerRef = useRef<HTMLInputElement>(null);
  // The selection to restore once the parent hands back the changed text.
  const pending = useRef<MarkdownSelection | null>(null);
  const [mode, setMode] = useState<Mode>("edit");

  useLayoutEffect(() => {
    latest.current = { value, onChange };
    const box = boxRef.current;
    const next = pending.current;
    if (!box || !next || next.value !== value) return;
    pending.current = null;
    box.focus();
    box.setSelectionRange(next.start, next.end);
  }, [value, onChange]);

  const current = (): MarkdownSelection => {
    const box = boxRef.current;
    return { value, start: box?.selectionStart ?? value.length, end: box?.selectionEnd ?? value.length };
  };
  const commit = (next: MarkdownSelection) => {
    pending.current = next;
    latest.current.value = next.value;
    latest.current.onChange(next.value);
  };

  const upload = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (!uploadImage || images.length === 0) return false;
    let at = current();
    for (const file of images) {
      const result = await uploadImage(file);
      // Another upload may have committed before React rendered the new value.
      const text = latest.current.value;
      if (text !== at.value) {
        const box = boxRef.current;
        const start = box?.value === text ? box.selectionEnd : pending.current?.end ?? text.length;
        at = { value: text, start, end: start };
      }
      at = insertMarkdown(at, result.markdown);
      commit(at);
    }
    return true;
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData?.files ?? []);
    if (uploadImage && files.some((file) => file.type.startsWith("image/"))) {
      event.preventDefault();
      void upload(files);
    }
  };
  const onDrop = (event: DragEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (uploadImage && files.some((file) => file.type.startsWith("image/"))) {
      event.preventDefault();
      void upload(files);
    }
  };

  const modes: TabItem<Mode>[] = [{ key: "edit", label: k("edit", "編輯") }, { key: "preview", label: k("preview", "預覽") }];
  const toolbar = mode === "edit" && (
    <div role="toolbar" aria-label={k("formats", "格式")} className={styles.toolbar}>
      {FORMATS.map(({ format, icon: Icon, label: fallback }) => {
        const name = k("format." + format, fallback);
        return (
          <button key={format} type="button" className={styles.tool} aria-label={name} title={name}
            // Keep the box focused so its selection is the one formatted.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => commit(applyMarkdownFormat(current(), format))}>
            <Icon size={16} aria-hidden="true" />
          </button>
        );
      })}
      {uploadImage && (
        <>
          <button type="button" className={styles.tool} aria-label={k("image", "插入圖片")} title={k("image", "插入圖片")}
            onMouseDown={(event) => event.preventDefault()} onClick={() => pickerRef.current?.click()}>
            <Image size={16} aria-hidden="true" />
          </button>
          <input ref={pickerRef} type="file" accept="image/*" multiple hidden aria-label={k("pickImage", "選擇圖片")}
            onChange={(event) => {
              void upload(Array.from(event.target.files ?? []));
              event.target.value = "";
            }} />
        </>
      )}
    </div>
  );

  const lead = (
    <div className={styles.lead}>
      {!hideLabel && <span className={styles.label}>{label}</span>}
      {toolbar}
      {toolbarAction && <div className={styles.action}>{toolbarAction}</div>}
    </div>
  );
  const box = (
    <TextArea ref={boxRef} id={id} label={label} hideLabel rows={rows} placeholder={placeholder} value={value} error={error} autoFocus={autoFocus}
      onChange={(event) => onChange(event.target.value)} onBlur={onBlur} onPaste={onPaste} onDrop={onDrop} />
  );

  if (!preview) {
    return <div className={styles.field}>{lead}{box}</div>;
  }
  return (
    <div className={styles.field}>
      <Tabs<Mode> size="sm" label={label} current={mode} onSelect={setMode} tabs={modes} lead={lead}>
        {mode === "edit"
          ? box
          : value.trim()
            ? <div className={styles.preview} style={{ minHeight: `calc(${rows} * 1.5em + 2 * var(--qj-space-3))` }}>
              <MarkdownRenderer>{value}</MarkdownRenderer>
            </div>
            : <p className={styles.empty}>{k("empty", "沒有內容")}</p>}
      </Tabs>
    </div>
  );
}
