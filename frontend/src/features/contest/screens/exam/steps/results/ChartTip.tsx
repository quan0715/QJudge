import type { CSSProperties, ReactNode } from "react";
import styles from "./ChartTip.module.scss";

type ChartTipProps = {
  /** Anchor as a share of the chart's width and height: the card sits just above it. */
  x: number;
  y: number;
  children: ReactNode;
};

/** A small card over a chart naming the highlighted mark; it follows the highlight, so the tiles below can raise it too. */
export function ChartTip({ x, y, children }: ChartTipProps) {
  // Near an edge the card leans inward so it stays over the chart.
  const shift = x < 0.15 ? "0%" : x > 0.85 ? "-100%" : "-50%";
  const style = { left: x * 100 + "%", top: y * 100 + "%", "--tip-shift": shift } as CSSProperties;
  return <div role="tooltip" className={styles.tip} style={style}>{children}</div>;
}
