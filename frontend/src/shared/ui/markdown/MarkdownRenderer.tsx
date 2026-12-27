import {
  cloneElement,
  memo,
  useEffect,
  useId,
  useState,
  useMemo,
  isValidElement,
  Children,
} from "react";
import ReactMarkdown from "react-markdown";
import type { Options as ReactMarkdownOptions } from "react-markdown";
import { loadMermaid } from "./loadMermaid";
import remarkGfm from "remark-gfm";
import { useOptionalModule } from "@/shared/hooks/useOptionalModule";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import {
  CodeSnippet,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from "@popcornt/ui";

import { normalizeMarkdownText } from "@/shared/utils/markdownText";

import "@/styles/markdown.scss";

const loadMath = () => import("./mathPlugins");
const loadHighlight = () => import("./highlightPlugin");

interface MarkdownRendererProps {
  children: string;
  /** Include math rendering (KaTeX) */
  enableMath?: boolean;
  /** Include syntax highlighting for code blocks */
  enableHighlight?: boolean;
  /** Enable copy button for code blocks */
  enableCopy?: boolean;
  /** Render ```mermaid code fences as diagrams (enable only for trusted docs) */
  enableMermaid?: boolean;
  /** Allow raw HTML in markdown (unsafe for untrusted content) */
  allowRawHtml?: boolean;
  /** Additional className for styling */
  className?: string;
  /** Inline styles */
  style?: React.CSSProperties;
}

// Extract language from code element className
const getLanguageFromClassName = (className?: string): string | null => {
  if (!className) return null;
  const match = className.match(/language-([\w-]+)/);
  return match ? match[1] : null;
};

// Extract text content from React children
const extractTextContent = (children: React.ReactNode): string => {
  if (typeof children === "string") return children;
  if (Array.isArray(children)) {
    return children.map(extractTextContent).join("");
  }
  if (isValidElement(children)) {
    const props = children.props as { children?: React.ReactNode };
    if (props.children) {
      return extractTextContent(props.children);
    }
  }
  return "";
};

const MermaidBlock: React.FC<{ chart: string }> = ({ chart }) => {
  const reactId = useId();
  const diagramId = useMemo(
    () => `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [reactId],
  );
  const [renderResult, setRenderResult] = useState<{
    chart: string;
    svg: string;
    hasError: boolean;
  } | null>(null);

  useEffect(() => {
    let isActive = true;

    loadMermaid()
      .then((mermaidApi) => mermaidApi.render(diagramId, chart))
      .then(({ svg: renderedSvg }) => {
        if (isActive) {
          setRenderResult({ chart, svg: renderedSvg, hasError: false });
        }
      })
      .catch(() => {
        if (isActive) {
          setRenderResult({ chart, svg: "", hasError: true });
        }
      });

    return () => {
      isActive = false;
    };
  }, [chart, diagramId]);

  const isCurrentResult = renderResult?.chart === chart;

  if (isCurrentResult && renderResult.hasError) {
    return (
      <div className="mermaid-block mermaid-block--error">
        <p>Mermaid 圖表語法無法渲染，以下顯示原始碼。</p>
        <pre>
          <code>{chart}</code>
        </pre>
      </div>
    );
  }

  if (!isCurrentResult || !renderResult.svg) {
    return (
      <div
        className="mermaid-block mermaid-block--loading"
        aria-label="Mermaid 圖表載入中"
      />
    );
  }

  return (
    <div
      className="mermaid-block"
      data-testid="mermaid-diagram"
      aria-label="Mermaid 圖表"
      role="img"
      dangerouslySetInnerHTML={{ __html: renderResult.svg }}
    />
  );
};

// Keep the highlighter's nested spans when the snippet collapses mid-token.
function visibleTokens(node: React.ReactNode, length: number): React.ReactNode {
  if (!length) return null;
  if (typeof node === "string") return node.slice(0, length);
  if (Array.isArray(node)) {
    let remaining = length;
    return node.map((child) => {
      if (!remaining) return null;
      const size = extractTextContent(child).length;
      const visible = size <= remaining ? child : visibleTokens(child, remaining);
      remaining = Math.max(0, remaining - size);
      return visible;
    });
  }
  if (isValidElement<{ children?: React.ReactNode }>(node)) {
    return cloneElement(node, {}, visibleTokens(node.props.children, length));
  }
  return node;
}

const CodeBlock: React.FC<{
  children: React.ReactNode;
  enableCopy: boolean;
  enableMermaid: boolean;
}> = ({ children, enableCopy, enableMermaid }) => {
  const { language, codeChildren } = useMemo(() => {
    let foundLanguage: string | null = null;
    let innerChildren: React.ReactNode = children;
    Children.forEach(children, (child) => {
      if (isValidElement(child)) {
        const props = child.props as {
          className?: string;
          children?: React.ReactNode;
        };
        if (props.className) {
          foundLanguage = getLanguageFromClassName(props.className);
        }
        if (props.children !== undefined) {
          innerChildren = props.children;
        }
      }
    });
    return {
      language: foundLanguage,
      codeChildren: innerChildren,
    };
  }, [children]);

  const trimmedCode = useMemo(
    () => extractTextContent(children).replace(/\n$/, ""),
    [children],
  );

  if (enableMermaid && language === "mermaid") {
    return <MermaidBlock chart={trimmedCode.trim()} />;
  }

  const isMultiLine = trimmedCode.includes("\n");

  return (
    <CodeSnippet
      variant={isMultiLine ? "multi" : "single"}
      className="code-block-wrapper"
      language={language ?? undefined}
      code={trimmedCode}
      wrap
      renderCode={(visible) => visibleTokens(codeChildren, visible.length)}
      hideCopy={!enableCopy}
      copiedLabel="已複製"
      copyLabel="複製程式碼"
      expandLabel="展開更多"
      collapseLabel="收合"
    />
  );
};

/**
 * Unified Markdown renderer component with consistent plugins.
 *
 * Features:
 * - GitHub Flavored Markdown (tables, task lists, strikethrough)
 * - Raw HTML support (aside, div, etc.) (optional)
 * - Math formulas with KaTeX (optional)
 * - Syntax highlighting (optional)
 * - Copy button for code blocks (optional)
 * - Mermaid diagrams for trusted docs (optional)
 *
 * Supported languages for syntax highlighting:
 * - C, C++, Python, Java, JavaScript, TypeScript
 * - Bash/Shell, YAML, JSON, SQL, CSS, HTML/XML
 *
 * @example
 * // Basic usage
 * <MarkdownRenderer>{markdownContent}</MarkdownRenderer>
 *
 * // With math formulas
 * <MarkdownRenderer enableMath>{contentWithMath}</MarkdownRenderer>
 *
 * // With copy button
 * <MarkdownRenderer enableCopy>{contentWithCode}</MarkdownRenderer>
 */
// Static base components — defined once at module scope so references stay
// stable across renders and never invalidate react-markdown's internal memo.
const BASE_COMPONENTS: Record<
  string,
  React.ComponentType<{ children?: React.ReactNode }>
> = {
  table: ({ children }) => (
    <Table label="資料表格" className="markdown-table">
      {children}
    </Table>
  ),
  thead: ({ children }) => <TableHead>{children}</TableHead>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children }) => <TableHeader>{children}</TableHeader>,
  td: ({ children }) => <TableCell>{children}</TableCell>,
};

const MarkdownRendererComponent: React.FC<MarkdownRendererProps> = ({
  children,
  enableMath = false,
  enableHighlight = false,
  enableCopy = false,
  enableMermaid = false,
  allowRawHtml = false,
  className = "",
  style,
}) => {
  const normalizedChildren = normalizeMarkdownText(children);
  const math = useOptionalModule(
    enableMath && (normalizedChildren.includes("$") || /(?:```|~~~)\s*math|math-(inline|display)|language-math/i.test(normalizedChildren)),
    loadMath,
  );
  // GFM supports nested fences, indented blocks and optionally raw HTML.
  const highlight = useOptionalModule(
    enableHighlight && /```|~~~| {4}|\t|<pre\b/i.test(normalizedChildren),
    loadHighlight,
  );

  const remarkPlugins = useMemo(() => {
    const plugins: NonNullable<ReactMarkdownOptions["remarkPlugins"]> = [
      remarkGfm,
    ];
    if (math) plugins.push(math.remarkMath);
    return plugins;
  }, [math]);

  const rehypePlugins = useMemo(() => {
    const plugins: NonNullable<ReactMarkdownOptions["rehypePlugins"]> = [];
    if (allowRawHtml) plugins.push(rehypeRaw);
    plugins.push(rehypeSlug);
    if (math) plugins.push(math.rehypeKatex);
    if (highlight) plugins.push(highlight.highlightPlugin);
    return plugins;
  }, [allowRawHtml, math, highlight]);

  const components = useMemo(() => {
    const PreBlock: React.ComponentType<{ children?: React.ReactNode }> = ({
      children: preChildren,
    }) => (
      <CodeBlock enableCopy={enableCopy} enableMermaid={enableMermaid}>
        {preChildren}
      </CodeBlock>
    );

    return { ...BASE_COMPONENTS, pre: PreBlock };
  }, [enableCopy, enableMermaid]);

  return (
    <div className={`markdown-body ${className}`.trim()} style={style}>
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {normalizedChildren}
      </ReactMarkdown>
    </div>
  );
};

// Memoize the whole renderer: identical children + flags should not re-parse
// and re-highlight. This is the single biggest win for chat message lists
// where completed bubbles re-render as new deltas arrive for later messages.
const MarkdownRenderer = memo(MarkdownRendererComponent);

export default MarkdownRenderer;
