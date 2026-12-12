import type { ComponentPropsWithoutRef, ReactElement } from "react";
import * as Primitive from "@radix-ui/react-tooltip";
import styles from "./Tooltip.module.scss";

type TooltipProps = Omit<ComponentPropsWithoutRef<typeof Primitive.Content>, "children" | "asChild"> & {
  label: string;
  /** One trigger that accepts a ref and forwards native events. */
  children: ReactElement;
  delayDuration?: number;
};

export function Tooltip({ label, children, delayDuration = 300, className, ...props }: TooltipProps) {
  return (
    <Primitive.Provider delayDuration={delayDuration}>
      <Primitive.Root>
        <Primitive.Trigger asChild>{children}</Primitive.Trigger>
        <Primitive.Portal>
          <Primitive.Content
            sideOffset={8}
            collisionPadding={8}
            hideWhenDetached
            className={[styles.tip, className].filter(Boolean).join(" ")}
            {...props}
          >
            {label}
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
    </Primitive.Provider>
  );
}
