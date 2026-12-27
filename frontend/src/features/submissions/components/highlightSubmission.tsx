import { createLowlight } from "lowlight";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import java from "highlight.js/lib/languages/java";
import python from "highlight.js/lib/languages/python";
import type { ReactNode } from "react";

const syntax = createLowlight({ c, cpp, java, python });

function renderTokens(nodes: ReturnType<typeof syntax.highlight>["children"]): ReactNode {
  return nodes.map((node, index) => {
    if (node.type === "text") return node.value;
    if (node.type !== "element") return null;
    const classes = node.properties.className;
    return (
      <span key={index} className={Array.isArray(classes) ? classes.join(" ") : undefined}>
        {renderTokens(node.children)}
      </span>
    );
  });
}

export function highlightSubmission(language: string, code: string) {
  if (!syntax.registered(language)) return code;
  return renderTokens(syntax.highlight(language, code).children);
}
