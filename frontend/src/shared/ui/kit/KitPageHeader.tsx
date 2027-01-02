import { PageHeader as SharedPageHeader, type PageHeaderProps } from "@popcornt/ui";
import styles from "./KitPageHeader.module.scss";

type EduPageHeaderProps = Omit<PageHeaderProps, "variant"> & {
  variant?: "exam" | "classroom";
};

/** Admin pages supply their own gutter. Standalone reading pages use a centered column. */
export function PageHeader({
  variant = "exam",
  flush = variant === "exam",
  className,
  floatingActionsOnMobile = variant === "classroom",
  ...props
}: EduPageHeaderProps) {
  const classroom = variant === "classroom";
  return (
    <SharedPageHeader
      {...props}
      variant={classroom ? "compact" : "default"}
      flush={flush}
      floatingActionsOnMobile={floatingActionsOnMobile}
      className={[classroom && !flush && styles.reading, className].filter(Boolean).join(" ")}
    />
  );
}
