import { Fragment, useId, type ReactNode } from "react";
import type { CarbonIconType } from "@carbon/icons-react";
import styles from "./Tabs.module.scss";

export type TabItem<K extends string> = { key: K; label: string; icon?: CarbonIconType };

type TabsProps<K extends string> = {
  label: string;
  tabs: TabItem<K>[];
  current: K;
  onSelect(key: K): void;
  /** lg names a page's views; sm switches a small area, such as editing and preview. */
  size?: "lg" | "sm";
  /** Content before the tabs on their line, such as the name of what they switch; the tabs then sit at the far end. */
  lead?: ReactNode;
  /** Content after the tabs on their line, held at the far end, such as the actions the tabs' content answers to. */
  trail?: ReactNode;
  /** The current tab's content. */
  children: ReactNode;
};

/**
 * Tabs read as one line of words, "甲 / 乙 / 丙": the current one lit, the others muted.
 * A tab's icon shows only while it is current and opens a space before the words, so the words slide aside with it.
 */
export function Tabs<K extends string>({ label, tabs, current, onSelect, size = "lg", lead, trail, children }: TabsProps<K>) {
  const id = useId();
  const tabId = (key: K) => id + "tab-" + key;
  return (
    <>
      <div className={styles.bar} data-size={size}>
        {lead}
        <div role="tablist" aria-label={label} className={styles.tabs}>
          {tabs.map((tab, index) => {
            const selected = tab.key === current;
            return (
              <Fragment key={tab.key}>
                {index > 0 && <span className={styles.slash} aria-hidden="true">/</span>}
                <button type="button" role="tab" id={tabId(tab.key)} aria-selected={selected} aria-controls={id + "panel"}
                  tabIndex={selected ? 0 : -1} className={styles.tab} onClick={() => onSelect(tab.key)}
                  onKeyDown={(event) => {
                    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                    if (!step) return;
                    event.preventDefault();
                    const next = tabs[(index + step + tabs.length) % tabs.length];
                    onSelect(next.key);
                    document.getElementById(tabId(next.key))?.focus();
                  }}>
                  {tab.icon && (
                    <span className={styles.iconSlot} aria-hidden="true">
                      <tab.icon size={size === "lg" ? 20 : 16} />
                    </span>
                  )}
                  {tab.label}
                </button>
              </Fragment>
            );
          })}
        </div>
        {trail && <div className={styles.trail}>{trail}</div>}
      </div>
      <div role="tabpanel" id={id + "panel"} aria-labelledby={tabId(current)} className={styles.panel}>
        {children}
      </div>
    </>
  );
}
