import { useTranslation } from "react-i18next";
import type { AnswerGroupRow, AnswerGroups } from "./resultsModel";
import styles from "./ShortAnswerGroups.module.scss";

const GROUPS = ["full", "partial", "zero"] as const;
const EDGE_MARKS: Record<string, string> = { " ": "␣", "\t": "⇥", "\n": "↵" };

/** Spaces at either end of an answer get a visible mark, so "18" and "18 " can be told apart. */
function Answer({ text }: { text: string }) {
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? ["", "", text, ""];
  const marks = (edge: string) => edge && <span className={styles.space}>{[...edge].map((char) => EDGE_MARKS[char] ?? "␣").join("")}</span>;
  return <code title={JSON.stringify(text)}>{marks(lead)}{core}{marks(trail)}</code>;
}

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
                  <li key={row.otherKinds ? "other" : "a:" + row.text}>
                    {row.otherKinds ? <span className={styles.other}>{answerText(row)}</span> : <Answer text={row.text} />}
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
