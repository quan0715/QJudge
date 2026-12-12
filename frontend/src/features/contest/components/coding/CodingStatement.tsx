import { useTranslation } from "react-i18next";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./CodingAnswerCard.module.scss";

const SECTIONS = ["description", "inputDescription", "outputDescription", "hint"] as const;

export function CodingStatement({ problem, disableCopy, children }: React.PropsWithChildren<{ problem: CodingProblemDetail; disableCopy?: boolean }>) {
  const { t } = useTranslation("problem");
  const blockCopy = (event: React.SyntheticEvent) => {
    if (disableCopy) event.preventDefault();
  };
  const limits = [
    t("difficulty." + problem.difficulty),
    problem.timeLimit && problem.timeLimit + " ms",
    problem.memoryLimit && problem.memoryLimit + " MB",
  ].filter(Boolean);
  const samples = problem.testCases?.filter((tc) => tc.isSample && !tc.isHidden) ?? [];
  return (
    <article className={styles.statement} data-protected={disableCopy || undefined} onCopy={blockCopy} onContextMenu={blockCopy}>
      {children}
      <p className={styles.limits}>
        {limits.map((item) => <span key={String(item)}>{item}</span>)}
      </p>
      {SECTIONS.map((key) => problem[key] && (
        <section key={key} className={styles.section}>
          {key !== "description" && <h3 className={styles.sectionLabel}>{t("section." + key)}</h3>}
          <MarkdownRenderer enableMath enableHighlight className={styles.markdown}>{problem[key]!}</MarkdownRenderer>
        </section>
      ))}
      {samples.map((tc, i) => (
        <section key={i} className={styles.section}>
          <h3 className={styles.sectionLabel}>{t("section.sampleTestCases")} {i + 1}</h3>
          <div className={styles.sample}>
            <pre>{tc.input}</pre>
            <pre>{tc.output}</pre>
          </div>
          {tc.explanation && <MarkdownRenderer enableMath className={styles.markdown}>{tc.explanation}</MarkdownRenderer>}
        </section>
      ))}
      {(["requiredKeywords", "forbiddenKeywords"] as const).map((key) => !!problem[key]?.length && (
        <section key={key} className={styles.section}>
          <h3 className={styles.sectionLabel}>{t("section." + key)}</h3>
          <code className={styles.keywords}>{problem[key]!.join(", ")}</code>
        </section>
      ))}
    </article>
  );
}
