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

/** A stable text placeholder with a shorter final line. */
export function SkeletonParagraph({ lines = 3 }: { lines?: number }) {
  return (
    <span className={styles.paragraph} aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <SkeletonLine key={index} size="sm" width={index === lines - 1 ? "65%" : "100%"} />
      ))}
    </span>
  );
}
