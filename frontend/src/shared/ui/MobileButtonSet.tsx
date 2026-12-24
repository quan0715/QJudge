import { Children, type ReactNode } from "react";
import styles from "./MobileButtonSet.module.scss";

interface MobileButtonSetProps {
  children: ReactNode;
}

export function MobileButtonSet({ children }: MobileButtonSetProps) {
  const actions = Children.toArray(children);
  if (actions.length === 0) return null;

  return (
    <div className={styles.root}>
      {actions}
    </div>
  );
}
