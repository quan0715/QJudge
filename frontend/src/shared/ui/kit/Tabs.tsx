import { Fragment, useId, type ComponentType, type ReactNode } from "react";
import { SelectionIndicator } from "./SelectionIndicator";
import { useTabPanels } from "./useTabPanels";
import styles from "./Tabs.module.scss";

export type TabItem<K extends string> = { key: K; label: string; icon?: ComponentType<{ size?: number }> };

type TabOptions<K extends string> = {
  label: string;
  tabs: readonly TabItem<K>[];
  current: K;
  onSelect(key: K): void;
  size?: "lg" | "sm";
  /** Slash for page views and editors, underline for grading. */
  variant?: "slash" | "underline";
  /** Selected text and icon. Defaults to primary for slash and neutral for underline. */
  emphasis?: "primary" | "neutral";
};

type TabListProps<K extends string> = TabOptions<K> & {
  className?: string;
  tabId(key: K): string;
  panelId(key: K): string;
};

/** For split layouts, spread useTabPanels().listProps here and panelProps() on the content. */
export function TabList<K extends string>({
  label, tabs, current, onSelect, variant = "slash", emphasis = variant === "slash" ? "primary" : "neutral", size = "lg", className, tabId, panelId,
}: TabListProps<K>) {
  const indicatorId = useId();
  return (
    <div role="tablist" aria-label={label} data-variant={variant} data-emphasis={emphasis} data-size={size}
      className={[styles.tabs, className].filter(Boolean).join(" ")}>
      {tabs.map((tab, index) => {
        const selected = tab.key === current;
        const button = (
          <button type="button" role="tab" id={tabId(tab.key)} aria-selected={selected}
            aria-controls={panelId(tab.key)}
            tabIndex={selected ? 0 : -1} className={styles.tab} onClick={() => onSelect(tab.key)}
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
                : (index + step + tabs.length) % tabs.length;
              const next = tabs[nextIndex];
              onSelect(next.key);
              event.currentTarget.ownerDocument.getElementById(tabId(next.key))?.focus();
            }}>
            {tab.icon && (
              <span className={styles.iconSlot} aria-hidden="true">
                <tab.icon size={size === "lg" ? 20 : 16} />
              </span>
            )}
            {tab.label}
            {variant === "underline" && selected && (
              <SelectionIndicator id={indicatorId} className={styles.indicator} />
            )}
          </button>
        );
        return (
          <Fragment key={tab.key}>
            {variant === "slash" && index > 0 && <span className={styles.slash} aria-hidden="true">/</span>}
            {button}
          </Fragment>
        );
      })}
    </div>
  );
}

export type TabsProps<K extends string> = TabOptions<K> & {
  lead?: ReactNode;
} & (
  | { children: ReactNode; panels?: never }
  /** Keep all panels mounted so switching tabs preserves local form state. */
  | { panels: Record<K, ReactNode>; children?: never }
);

export function Tabs<K extends string>({ lead, children, panels, ...options }: TabsProps<K>) {
  const { listProps, panelProps } = useTabPanels(options.current, panels ? "persistent" : "single");
  return (
    <>
      <div className={styles.bar} data-size={options.size ?? "lg"} data-variant={options.variant ?? "slash"}>
        {lead}
        <TabList {...options} {...listProps} />
      </div>
      {panels ? options.tabs.map(({ key }) => (
        <div key={key} {...panelProps(key)} className={styles.panel}>{panels[key]}</div>
      )) : (
        <div {...panelProps()} className={styles.panel}>{children}</div>
      )}
    </>
  );
}
