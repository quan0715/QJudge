import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.scss";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** A command on this page. Going somewhere next is a TextLink, not a Button. */
  kind?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
};

export function Button({ kind = "secondary", size = "md", type = "button", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      data-kind={kind}
      data-size={size}
      className={[styles.button, className].filter(Boolean).join(" ")}
    />
  );
}
