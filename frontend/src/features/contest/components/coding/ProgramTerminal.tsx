import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SendAlt } from "@carbon/icons-react";
import { Button, TextInput } from "@/shared/ui/kit";
import type { TerminalSnapshot } from "@/core/ports/problem.repository";
import styles from "./ProgramTerminal.module.scss";

export function ProgramTerminal({ snapshot, send }: {
  snapshot: TerminalSnapshot;
  send: (line: string) => boolean;
}) {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding.terminal" });
  const [line, setLine] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const { status, output } = snapshot;
  const running = status === "running";

  useEffect(() => {
    if (running) input.current?.focus({ preventScroll: true });
  }, [running]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [output, status]);

  return (
    <section className={styles.terminal} aria-label={t("title")}>
      <div ref={log} className={styles.log} role="log" aria-live="polite" tabIndex={0}>
        {output && <pre>{output}</pre>}
        {!running && <div role="status" className={styles.status}>{t(status)}</div>}
      </div>
      {running && (
        <form className={styles.prompt} onSubmit={event => {
          event.preventDefault();
          if (send(line)) setLine("");
          input.current?.focus();
        }}>
          <span aria-hidden="true">›</span>
          <TextInput ref={input} label={t("input")} hideLabel value={line} autoComplete="off"
            spellCheck={false} maxLength={1024} placeholder={t("hint")}
            onChange={event => setLine(event.target.value)} />
          <Button type="submit" kind="ghost" size="sm" aria-label={t("send")}>
            <SendAlt size={16} aria-hidden="true" />
          </Button>
        </form>
      )}
    </section>
  );
}
