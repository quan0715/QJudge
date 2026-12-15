import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit/Button";

let ready = false;

/** Also used before starting a timed attempt. No exam request until the editor is ready. */
export function EditorReady({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const { t } = useTranslation("common");
  const [state, setState] = useState(ready ? "ready" : "loading");
  useEffect(() => {
    if (state !== "loading") return;
    let active = true;
    const timeout = window.setTimeout(() => {
      active = false;
      setState("failed");
    }, 30000);
    import("./monacoRuntime").then(() => {
      ready = true;
      if (active) setState("ready");
    }, () => {
      if (active) setState("failed");
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [state]);

  if (state === "ready") return children;
  if (state === "loading") return fallback ?? <p role="status">{t("codeEditor.loading")}</p>;
  return <div role="alert">
    <p>{t("codeEditor.failed")}</p>
    <Button onClick={() => setState("loading")}>{t("codeEditor.retry")}</Button>
  </div>;
}
