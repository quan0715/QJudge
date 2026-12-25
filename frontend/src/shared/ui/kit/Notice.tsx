import { Notification } from "@popcornt/ui";
import type { CSSProperties, ReactNode } from "react";
import type { StatusTone } from "./StatusIndicator";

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
    <Notification tone={tone === "accent" ? "info" : tone} title={title}
      className={className} style={style} data-tone={tone} role={role}>
      {description && <div>{description}</div>}
      {children}
    </Notification>
  );
}
