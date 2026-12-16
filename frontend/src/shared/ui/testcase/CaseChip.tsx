import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/shared/ui/kit";
import styles from "./CaseChip.module.scss";

export function CaseChips({ className, ...props }: ComponentProps<"div">) {
  return <div className={[styles.cases, className].filter(Boolean).join(" ")} {...props} />;
}

type CaseChipProps = Omit<ComponentProps<typeof Button>, "children" | "kind" | "size" | "className"> & {
  number?: number;
  icon: ReactNode;
};

export function CaseChip({ number, icon, ...props }: CaseChipProps) {
  return (
    <Button kind="ghost" className={styles.chip} {...props}>
      <span className={styles.symbol} aria-hidden="true">{icon}</span>
      {number != null && <span><span className={styles.hash}>#</span>{number}</span>}
    </Button>
  );
}
