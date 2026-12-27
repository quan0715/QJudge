import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/shared/ui/kit";
import styles from "./CaseChip.module.scss";

export function CaseChips({ className, ...props }: ComponentProps<"div">) {
  return <div className={[styles.cases, className].filter(Boolean).join(" ")} {...props} />;
}

type CaseChipProps = Omit<ComponentProps<"button">, "children" | "className"> & {
  number?: number;
  icon: ReactNode;
};

export function CaseChip({ number, icon, ...props }: CaseChipProps) {
  return (
    <Button kind="ghost" className={styles.chip} icon={<span className={styles.symbol} aria-hidden="true">{icon}</span>} iconPosition="before" {...props}>
      {number != null && <span><span className={styles.hash}>#</span>{number}</span>}
    </Button>
  );
}
