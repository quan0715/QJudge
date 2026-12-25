import { forwardRef, type ReactNode } from "react";
import type { UiIconProps } from "@popcornt/ui";

export function formatIcon(name: string, drawing: ReactNode) {
  const Icon = forwardRef<SVGSVGElement, UiIconProps>(function FormatIcon(
    { size = 16, title, tabIndex, ...props }, ref,
  ) {
    const labelled = title || props["aria-label"] || props["aria-labelledby"];
    return (
      <svg ref={ref} width={size} height={size} viewBox="0 0 32 32" fill="none"
        stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden={labelled ? undefined : true} role={labelled ? "img" : undefined}
        tabIndex={tabIndex === undefined ? undefined : Number(tabIndex)} {...props}>
        {title && <title>{title}</title>}
        {drawing}
      </svg>
    );
  });
  Icon.displayName = name;
  return Icon;
}

export const ChoiceListIcon = formatIcon("ChoiceListIcon", (
  <>
    <circle cx="6" cy="10" r="3.5" stroke="var(--qj-brand, currentColor)" />
    <circle cx="6" cy="10" r="1.5" fill="var(--qj-brand, currentColor)" stroke="none" />
    <circle cx="6" cy="22" r="3.5" />
    <path d="M14 10h15M14 22h11" />
  </>
));

export const CodeBracketsIcon = formatIcon("CodeBracketsIcon", (
  <>
    <path d="M9 9 2 16l7 7M23 9l7 7-7 7" />
    <path d="M19 5 13 27" stroke="var(--qj-brand, currentColor)" />
  </>
));

export const TextAlignLeft = formatIcon("TextAlignLeft", <path d="M5 6h22M5 13h15M5 20h22M5 27h14" />);
export const FunctionMath = formatIcon("FunctionMath", <path d="M24 5c-9-4-8 7-10 16-1 6-4 8-8 6M8 13h14M21 20l7 8m0-8-7 8" />);
export const TextFont = formatIcon("TextFont", <path d="M4 10V5h24v5M16 5v22m-6 0h12" />);
export const Heading = formatIcon("Heading", <path d="M6 5v22M26 5v22M6 16h20" />);
export const Link = formatIcon("Link", <path d="m13 10 4-4a6 6 0 0 1 9 9l-4 4m-3 3-4 4a6 6 0 0 1-9-9l4-4m1 10 10-10" />);
export const MarkdownCode = formatIcon("MarkdownCode", <path d="M9 9 2 16l7 7M23 9l7 7-7 7M19 5 13 27" />);
export const ListBulleted = formatIcon("ListBulleted", <path d="M4 7h1M4 16h1M4 25h1M11 7h17M11 16h17M11 25h17" />);
export const ListNumbered = formatIcon("ListNumbered", <path d="M3 6l2-1v7M3 12h4M3 20c0-3 5-3 5 0l-5 6h5M13 7h15M13 16h15M13 25h15" />);
export const Quotes = formatIcon("Quotes", <path d="M5 18V9h8v10l-5 5m-3-6h8m6 0V9h8v10l-5 5m-3-6h8" />);
export const TextBold = formatIcon("TextBold", <path strokeWidth={3} d="M8 16h10a5 5 0 0 0 0-10H8v20h11a5 5 0 0 0 0-10" />);
export const TextItalic = formatIcon("TextItalic", <path d="M14 6h12M6 26h12M20 6l-8 20" />);

export const Undo = formatIcon("Undo", <path d="M11 5 4 12l7 7M5 12h13a9 9 0 0 1 9 9v5" />);
export const Redo = formatIcon("Redo", <path d="m21 5 7 7-7 7m6-7H14a9 9 0 0 0-9 9v5" />);
export const Image = formatIcon("Image", <><rect x="4" y="4" width="24" height="24" rx="2" /><circle cx="11" cy="11" r="2" /><path d="m5 25 7-7 4 4 6-8 6 7" /></>);
export const Document = formatIcon("Document", <path d="M7 3h12l6 6v20H7zM19 3v7h6M12 16h8m-8 6h8" />);
export const CheckboxIcon = formatIcon("CheckboxIcon", <><rect x="4" y="4" width="24" height="24" rx="2" /><path d="m9 16 5 5 9-10" /></>);
export const RadioButtonIcon = formatIcon("RadioButtonIcon", <><circle cx="16" cy="16" r="12" /><circle cx="16" cy="16" r="5" fill="currentColor" /></>);
export const BooleanIcon = formatIcon("BooleanIcon", <path d="m2 15 5 5L16 9m3 3 10 10m0-10L19 22" />);
export const GroupObjects = formatIcon("GroupObjects", <path d="M4 4h17v17H4zM11 21v7h17V11h-7" />);
