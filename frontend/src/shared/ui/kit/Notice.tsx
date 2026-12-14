import { InformationFilled } from "@carbon/icons-react";
import type { CSSProperties, ReactNode } from "react";
import { StatusIndicator, type StatusTone } from "./StatusIndicator";
import styles from "./Feedback.module.scss";

export interface NoticeProps {
  tone?: Exclude<StatusTone, "neutral">;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  role?: "status" | "alert";
}

export function Notice({
  tone = "accent",
  title,
  description,
  children,
  className,
  style,
  role = tone === "danger" ? "alert" : "status",
}: NoticeProps) {
  return (
    <div
      className={[styles.notice, className].filter(Boolean).join(" ")}
      data-tone={tone}
      role={role}
      style={style}
    >
      <StatusIndicator
        iconOnly
        tone={tone}
        icon={tone === "accent" ? InformationFilled : undefined}
      />
      <div>
        <div className={styles.title}>{title}</div>
        {description && <div className={styles.description}>{description}</div>}
        {children}
      </div>
    </div>
  );
}
