import type { ComponentPropsWithRef, ReactNode } from "react";
import styles from "./PanelBar.module.scss";

/**
 * The top bar of a panel, drawer or dialog. It is as tall as the page's bar and has the same rule under it,
 * so a panel opened beside the page lines up with it. Fill it with `PanelBarTitle`, `PanelBarMeta` and square
 * `ToolbarSegment`s; a `ToolbarSpacer` pushes what follows to the far edge.
 */
export function PanelBar({ children }: { children: ReactNode }) {
  return <header className={styles.bar}>{children}</header>;
}

/** The panel's name, at the bar's title size; it trims with an ellipsis when the bar runs out of room. */
export function PanelBarTitle({ className, ...props }: ComponentPropsWithRef<"h2">) {
  return <h2 {...props} className={[styles.title, className].filter(Boolean).join(" ")} />;
}

/** Quiet text after the title, such as who the panel is about or whether it has saved. */
export function PanelBarMeta({ children }: { children: ReactNode }) {
  return <span className={styles.meta}>{children}</span>;
}
