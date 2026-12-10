import { useId, type ReactNode } from "react";
import styles from "./PrepareSteps.module.scss";

type StepRowProps = {
  index: number;
  title: string;
  /** The first step still open: its number takes the brand colour. */
  current: boolean;
  /** The step's own action or reading, at the end of its title line. */
  aside?: ReactNode;
  children?: ReactNode;
};

/** One stop on the prepare path: a big number, the step's name, and what the step holds. */
export function StepRow({ index, title, current, aside, children }: StepRowProps) {
  const titleId = useId();
  return (
    <section className={styles.step} aria-labelledby={titleId} aria-current={current ? "step" : undefined}>
      <span className={styles.number} aria-hidden="true">{index}</span>
      <div className={styles.main}>
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>{title}</h2>
          {aside && <div className={styles.aside}>{aside}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}

/** The quiet link-like button that opens or closes a step for editing; navigation, so the edit guard lets it through. */
export function StepToggle({ children, onClick }: { children: ReactNode; onClick(): void }) {
  return <button type="button" data-navigation="" className={styles.toggle} onClick={onClick}>{children}</button>;
}
