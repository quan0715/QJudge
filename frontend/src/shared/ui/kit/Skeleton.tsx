import type { CSSProperties } from "react";
import styles from "./Skeleton.module.scss";

export function SkeletonBlock({
  width,
  height,
  shape = "rect",
  className,
}: {
  width?: string | number;
  height?: string | number;
  shape?: "rect" | "circle" | "pill";
  className?: string;
}) {
  const style: CSSProperties = {};
  if (width !== undefined) style.width = typeof width === "number" ? `${width}px` : width;
  if (height !== undefined) style.height = typeof height === "number" ? `${height}px` : height;
  return (
    <span
      aria-hidden="true"
      className={[styles.block, className].filter(Boolean).join(" ")}
      data-shape={shape}
      style={style}
    />
  );
}

export function SkeletonLine({
  width = "100%",
  size = "md",
  className,
}: {
  width?: string | number;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={[styles.line, className].filter(Boolean).join(" ")}
      data-size={size}
      style={{ width: typeof width === "number" ? `${width}px` : width }}
    />
  );
}
