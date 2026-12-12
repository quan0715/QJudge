import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.scss";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** text: no fill or border, brand-coloured label; for a row's one action next to its content. */
  kind?: "primary" | "secondary" | "ghost" | "danger" | "text";
  size?: "lg" | "md" | "sm";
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
