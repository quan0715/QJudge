import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { editorFontFamily } from "@/shared/ui/editor/useEditorTheme";
import { TextInput } from "@/shared/ui/kit";
import type { TerminalSnapshot } from "@/core/ports/problem.repository";
import styles from "./ProgramTerminal.module.scss";

export function ProgramTerminal({ snapshot, send, active }: {
  active: boolean;
  snapshot: TerminalSnapshot;
  send: (line: string) => boolean;
}) {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding.terminal" });
  const { editorFontSize } = useUserPreferences();
  const [line, setLine] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const { status, output } = snapshot;
  const running = status === "running";
  // A prompt without a trailing newline shares its line with the cursor.
  const split = running ? output.lastIndexOf("\n") + 1 : output.length;

  useEffect(() => {
    if (active && running) input.current?.focus();
  }, [active, running]);
  useEffect(() => {
    if (active && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [active, output, status]);

  return (
    <div
      hidden={!active}
      ref={log}
      role="log"
      aria-label={t("title")}
      className={styles.terminal}
      style={{ fontFamily: editorFontFamily, fontSize: editorFontSize }}
      data-running={running || undefined}
      data-starting={status === "queued" || status === "compiling" || undefined}
      onClick={() => {
        if (window.getSelection()?.isCollapsed) input.current?.focus();
      }}
    >
      {split > 0 && <pre>{output.slice(0, split)}</pre>}
      {running ? (
        <form className={styles.prompt} onSubmit={event => {
          event.preventDefault();
          if (send(line)) setLine("");
        }}>
          <span>{output.slice(split)}</span>
          <TextInput className={styles.line} ref={input} label={t("input")} hideLabel value={line}
            autoComplete="off" autoCapitalize="off" enterKeyHint="send" spellCheck={false}
            maxLength={1024} onChange={event => setLine(event.target.value)} />
        </form>
      ) : <div role="status" className={styles.status}>{t(status)}</div>}
    </div>
  );
}
