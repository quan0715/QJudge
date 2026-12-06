import styles from "./LiveWorkbench.module.scss";

export type SignalKind = "noScreen" | "connecting" | "lost";

/** Line drawings for a window with nothing to show, centred in place of a status sentence. */
export function SignalArt({ kind, label }: { kind: SignalKind; label: string }) {
  return (
    <svg className={styles.signalArt} data-kind={kind} viewBox="0 0 96 72" role="img" aria-label={label}>
      {kind === "lost" ? (
        <g className={styles.artLine}>
          <path d="M18 34a42 42 0 0 1 60 0" />
          <path d="M28 44a28 28 0 0 1 40 0" />
          <path d="M38 54a14 14 0 0 1 20 0" />
          <circle cx="48" cy="62" r="2.5" className={styles.artFill} />
          <path d="M24 14 72 66" className={styles.artAccent} />
        </g>
      ) : (
        <g className={styles.artLine}>
          <rect x="16" y="10" width="64" height="42" rx="4" />
          <path d="M48 52v8M36 62h24" />
          {kind === "noScreen" ? (
            <path d="M26 18 70 46" />
          ) : (
            <g className={styles.artDots}>
              <circle cx="38" cy="31" r="3" />
              <circle cx="48" cy="31" r="3" />
              <circle cx="58" cy="31" r="3" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
