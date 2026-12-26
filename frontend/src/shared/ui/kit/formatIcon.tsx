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
