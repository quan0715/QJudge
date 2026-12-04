import { useTranslation } from "react-i18next";
import type { AnswerGroupRow, AnswerGroups } from "./resultsModel";
import styles from "./ShortAnswerGroups.module.scss";

const GROUPS = ["full", "partial", "zero"] as const;

/** A short-answer question's answers, grouped by the score they earned, as written. */
export function ShortAnswerGroups({ groups }: { groups: AnswerGroups }) {
  const { t } = useTranslation("contest");
  const answerText = (row: AnswerGroupRow) =>
    row.otherKinds ? t("examWorkspace.results.otherKinds", { count: row.otherKinds }) : row.text;
  return (
    <div className={styles.root}>
      <div className={styles.groups}>
        {GROUPS.filter((key) => groups[key].length > 0).map((key) => {
          const title = t("examWorkspace.results." + key);
          const people = groups[key].reduce((sum, row) => sum + row.count, 0);
          return (
            <section key={key} className={styles.group} data-tone={key}>
              <h5 className={styles.title}>
                {title}
                <span>{t("examWorkspace.results.people", { count: people })}</span>
              </h5>
              <ul className={styles.list} aria-label={title}>
                {groups[key].map((row) => (
                  <li key={row.otherKinds ? "other" : row.text}>
                    {row.otherKinds ? <span className={styles.other}>{answerText(row)}</span> : <code>{row.text}</code>}
                    <span className={styles.count}>{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <p className={styles.footer}>
        {t("examWorkspace.results.shortFooter", { unanswered: groups.unanswered, ungraded: groups.ungraded })}
      </p>
    </div>
  );
}
