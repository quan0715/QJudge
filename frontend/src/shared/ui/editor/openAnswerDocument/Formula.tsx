import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

export function Formula({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { throwOnError: false, trust: false, displayMode: display });
    } catch {
      return null;
    }
  }, [latex, display]);

  return html === null ? <span>{latex}</span> : <span dangerouslySetInnerHTML={{ __html: html }} />;
}
