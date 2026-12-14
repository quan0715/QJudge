import type { ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./TextLink.module.scss";

type TextLinkBase = {
  /** Trailing icon, such as ArrowRight; it slides forward on hover. */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
};

export type TextLinkProps =
  /** The label of a larger target, such as a whole ListRow: drawn as a link, not focusable or clickable itself. */
  | (TextLinkBase & { as: "span"; onClick?: never })
  | (TextLinkBase & { as?: never } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className">);

/**
 * Text that takes the reader somewhere next: brand ink, no box. It is a link, not a Button kind — a command that
 * stays on the page is a ghost Button. as="span" labels a target that already is the link, such as a whole row;
 * inside a hover scope (ListRow) it lights up when the whole row is hovered.
 */
export function TextLink({ icon, className, children, ...props }: TextLinkProps) {
  const classes = className ? `${styles.link} ${className}` : styles.link;
  const content = (
    <>
      {children}
      {icon != null && <span className={styles.icon}>{icon}</span>}
    </>
  );

  if (props.as === "span") {
    return (
      <span className={classes} data-text-link="" data-static="">
        {content}
      </span>
    );
  }

  return (
    <button type="button" {...props} className={classes} data-text-link="">
      {content}
    </button>
  );
}
