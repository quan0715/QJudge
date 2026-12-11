import { useLayoutEffect, useRef } from "react";
import styles from "./InlineText.module.scss";

type InlineTextProps = {
  /** Names the field for assistive tech, and shows as the hint while it is empty. */
  label: string;
  value: string;
  onChange(value: string): void;
  onFocus?(): void;
  /** A title reads large; body text reads at the page's size. */
  variant?: "title" | "body";
  /** Body text keeps several lines and grows with them. */
  multiline?: boolean;
};

/** Text that is edited where it reads, at the size it reads, as in a document: no box until it is hovered or focused. */
export function InlineText({ label, value, onChange, onFocus, variant = "body", multiline = false }: InlineTextProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  // A text area grows with its lines instead of scrolling inside.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = element.scrollHeight + "px";
  }, [value]);

  const shared = { "aria-label": label, placeholder: label, value, onFocus, className: styles.text, "data-variant": variant };
  return multiline ? (
    <textarea ref={area} rows={1} {...shared} onChange={(event) => onChange(event.target.value)} />
  ) : (
    <input type="text" {...shared} onChange={(event) => onChange(event.target.value)} />
  );
}
