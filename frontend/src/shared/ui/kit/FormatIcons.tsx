import { forwardRef, type ReactNode } from "react";
import type { CarbonIconProps } from "@carbon/icons-react";

function formatIcon(name: string, drawing: ReactNode) {
  const Icon = forwardRef<SVGSVGElement, CarbonIconProps>(function FormatIcon(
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
