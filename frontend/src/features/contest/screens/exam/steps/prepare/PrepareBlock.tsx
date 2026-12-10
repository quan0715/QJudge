import { useId, type ReactNode } from "react";
import { ChevronDown } from "@carbon/icons-react";
import { Button } from "@/shared/ui/kit";
import styles from "./PrepareBlocks.module.scss";

type PrepareBlockProps = {
  index: number;
  title: string;
  active: boolean;
  /** Opens the block, or folds it when it is the open one. */
  onToggle(): void;
  /** What the folded block shows. */
  summary: ReactNode;
  /** The block's editor, shown in place while it is open. */
  children: ReactNode;
  /** Moves on from the open block: to the next one, or folds the last. */
  next: { label: string; onClick(): void };
};

/** One block of the prepare page: a number, a title and a summary while folded; opened, its editor in place and a way on. */
export function PrepareBlock({ index, title, active, onToggle, summary, children, next }: PrepareBlockProps) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <section className={styles.block} aria-labelledby={titleId} data-active={active || undefined}>
      <div className={styles.head}>
        <span className={styles.number} aria-hidden="true">{index}</span>
        <div className={styles.headMain}>
          <h2 id={titleId} className={styles.title}>
            {/* Navigation, so a started exam's edit guard lets it through; it stretches over the whole folded head. */}
            <button type="button" data-navigation="" className={styles.toggle} aria-expanded={active} aria-controls={bodyId} onClick={onToggle}>
              {title}
            </button>
          </h2>
          {!active && <div className={styles.summary}>{summary}</div>}
        </div>
        <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
      </div>
      {active && (
        <div id={bodyId} className={styles.body}>
          {children}
          <div className={styles.foot}>
            <Button kind="secondary" size="sm" data-navigation="" onClick={next.onClick}>{next.label}</Button>
          </div>
        </div>
      )}
    </section>
  );
}
