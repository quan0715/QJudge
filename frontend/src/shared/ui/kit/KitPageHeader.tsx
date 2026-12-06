import type { ReactNode } from "react";
import styles from "./KitPageHeader.module.scss";

type PageHeaderProps = {
  variant?: "exam" | "classroom";
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ variant = "exam", leading, title, meta, actions }: PageHeaderProps) {
  return (
    <header className={styles.header} data-variant={variant}>
      {leading && <div className={styles.leading}>{leading}</div>}
      <div className={styles.heading}>
        <h1 className={styles.title}>{title}</h1>
        {meta != null && <div className={styles.meta}>{meta}</div>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
