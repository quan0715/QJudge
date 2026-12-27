import { useMemo } from "react";
import { useOptionalModule } from "@/shared/hooks/useOptionalModule";

const loadRenderer = () => import("./formulaRenderer");

export function Formula({ latex, display = false }: { latex: string; display?: boolean }) {
  const renderer = useOptionalModule(Boolean(latex), loadRenderer);
  const html = useMemo(() => {
    if (!renderer) return null;
    try {
      return renderer.katex.renderToString(latex, { throwOnError: false, trust: false, displayMode: display });
    } catch {
      return null;
    }
  }, [latex, display, renderer]);

  return html === null ? <span>{latex}</span> : <span dangerouslySetInnerHTML={{ __html: html }} />;
}
