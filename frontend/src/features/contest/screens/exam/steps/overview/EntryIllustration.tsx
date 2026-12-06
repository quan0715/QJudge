import type { EntryKey } from "./overviewModel";
import styles from "./OverviewStep.module.scss";

/** One small line drawing per entry, coloured by the entry's own tokens. */
export function EntryIllustration({ entry }: { entry: EntryKey }) {
  return (
    <svg viewBox="0 0 64 48" className={styles.illustration} aria-hidden="true">
      {entry === "prepare" && <>
        <rect x="8" y="4" width="34" height="40" className={styles.paper} />
        <line x1="15" y1="14" x2="35" y2="14" /><line x1="15" y1="22" x2="35" y2="22" /><line x1="15" y1="30" x2="27" y2="30" />
        <path d="M38 40 L54 16 L58 19 L42 43 Z" className={styles.accent} />
      </>}
      {entry === "proctor" && <>
        <rect x="6" y="6" width="22" height="16" className={styles.paper} /><rect x="34" y="6" width="22" height="16" className={styles.paper} />
        <rect x="6" y="27" width="22" height="16" className={styles.paper} /><rect x="34" y="27" width="22" height="16" className={styles.accent} />
        <circle cx="45" cy="35" r="3" className={styles.paper} />
      </>}
      {entry === "grade" && <>
        <rect x="8" y="4" width="34" height="40" className={styles.paper} />
        <path d="M15 16 l4 4 l8 -8" fill="none" /><path d="M15 32 l4 4 l8 -8" fill="none" />
        <circle cx="48" cy="34" r="9" className={styles.accent} />
      </>}
      {entry === "results" && <>
        <rect x="10" y="28" width="9" height="15" rx="2" className={styles.accent} />
        <rect x="25" y="16" width="9" height="27" rx="2" className={styles.paper} />
        <rect x="40" y="6" width="9" height="37" rx="2" className={styles.accent} />
        <line x1="4" y1="44" x2="58" y2="44" />
      </>}
    </svg>
  );
}
