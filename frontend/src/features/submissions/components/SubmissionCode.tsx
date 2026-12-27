import { memo } from "react";
import { editorBackground, editorFontFamily, useEditorTheme } from "@/shared/ui/editor/useEditorTheme";
import { useOptionalModule } from "@/shared/hooks/useOptionalModule";
import styles from "./SubmissionDetailModal.module.scss";

const loadHighlight = () => import("./highlightSubmission");

export const SubmissionCode = memo(function SubmissionCode({
  language, code, label,
}: { language: string; code: string; label: string }) {
  const { editorTheme } = useEditorTheme();
  const syntax = useOptionalModule(Boolean(code), loadHighlight);
  const lines = code.split("\n").map((_, index) => index + 1).join("\n");
  return (
    <pre
      className={styles.preview}
      data-theme={editorTheme}
      style={{ backgroundColor: editorBackground[editorTheme], fontFamily: editorFontFamily }}
      tabIndex={0}
      aria-label={label}
    >
      <span aria-hidden="true">{lines}</span>
      <code>{syntax ? syntax.highlightSubmission(language, code) : code}</code>
    </pre>
  );
});
