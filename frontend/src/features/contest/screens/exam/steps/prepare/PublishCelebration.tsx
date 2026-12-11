import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Launch } from "@carbon/icons-react";
import styles from "./PublishCelebration.module.scss";

const SPARKS = 12;

type PublishCelebrationProps = {
  /** When students can start, as a short line such as "12/16（週三）15:58". */
  start: string;
  previewHref?: string;
  onDone(): void;
};

/** The moment after publishing: a check that draws itself and throws sparks, which the teacher can set off again, then a way on. */
export function PublishCelebration({ start, previewHref, onDone }: PublishCelebrationProps) {
  const { t } = useTranslation("contest");
  const k = (key: string, fallback: string, options?: Record<string, unknown>) => t("examWorkspace.prepare.celebrate." + key, fallback, options);
  // Each round remounts the mark, so its drawing and sparks play again.
  const [round, setRound] = useState(0);
  const title = k("title", "考試已發布");
  return (
    <section role="status" aria-label={title} className={styles.celebration}>
      <button key={round} type="button" data-navigation="" className={styles.mark} aria-label={k("again", "再慶祝一次")}
        onClick={() => setRound((value) => value + 1)}>
        {Array.from({ length: SPARKS }, (_, index) => (
          <span key={index} className={styles.spark} aria-hidden="true"
            style={{ "--angle": `${(360 / SPARKS) * index}deg`, "--reach": index % 2 ? "46px" : "62px" } as CSSProperties} />
        ))}
        <svg viewBox="0 0 64 64" className={styles.check} aria-hidden="true">
          <circle className={styles.ring} cx="32" cy="32" r="28" pathLength={1} />
          <path className={styles.tick} d="M20 33 L28.5 41.5 L45 24" pathLength={1} />
        </svg>
      </button>
      <div className={styles.copy}>
        <p className={styles.title}>{title}</p>
        {start && <p className={styles.detail}>{k("startsAt", "學生會在 {{start}} 開始作答", { start })}</p>}
        <div className={styles.actions}>
          {previewHref && (
            <a className={styles.action} href={previewHref} target="_blank" rel="noopener">
              {t("examWorkspace.prepare.studentPreview", "學生預覽")}
              <Launch size={14} aria-hidden="true" />
            </a>
          )}
          <button type="button" data-navigation="" className={styles.action} data-primary="" onClick={onDone}>
            {k("done", "完成")}
          </button>
        </div>
      </div>
    </section>
  );
}
