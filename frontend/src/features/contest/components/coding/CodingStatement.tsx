import { PanelBar } from "@/shared/ui/kit";
import { OriginalButton } from "@/shared/ui/questionLanguage/OriginalButton";
import { useQuestionLanguage } from "@/shared/ui/questionLanguage/useQuestionLanguage";
import { useTranslation } from "react-i18next";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { SampleIO } from "./SampleIO";
import styles from "./CodingAnswerCard.module.scss";

const SECTIONS = ["description", "inputDescription", "outputDescription", "hint"] as const;
const FIELD: Record<(typeof SECTIONS)[number], string> = {
  description: "description",
  inputDescription: "input_description",
  outputDescription: "output_description",
  hint: "hint",
};

interface StatementProps {
  problem: CodingProblemDetail;
  problemLabel: string;
  /** Scopes the remembered "show original" choice; without it the choice is not kept. */
  contestId?: string;
  disableCopy?: boolean;
  points?: number;
}

export function CodingStatement({ problem, problemLabel, contestId = "", disableCopy, points }: StatementProps) {
  const { t } = useTranslation("problem");
  const { t: contest } = useTranslation("contest");
  const language = useQuestionLanguage(problem, contestId, problem.id);
  const text = (key: (typeof SECTIONS)[number]) => language.fields?.[FIELD[key]] || problem[key];
  const blockCopy = (event: React.SyntheticEvent) => {
    if (disableCopy) event.preventDefault();
  };
  const limits = [
    problem.timeLimit && problem.timeLimit + " ms",
    problem.memoryLimit && problem.memoryLimit + " MB",
  ].filter(Boolean);
  const samples = problem.testCases?.filter((tc) => tc.isSample && !tc.isHidden) ?? [];
  return (
    <>
      <PanelBar inset="content" className={styles.limits}>
        <span className={styles.summary}>
          {points != null && <span>{contest("studentWorkspace.points", "{{points}} 分", { points })}</span>}
          <span>{t("difficulty." + problem.difficulty)}</span>
        </span>
        {limits.length > 0 && (
          <span className={styles.resources}>
            {limits.map(item => <span key={String(item)}>{item}</span>)}
          </span>
        )}
      </PanelBar>
      <article className={styles.statement} data-protected={disableCopy || undefined} onCopy={blockCopy} onContextMenu={blockCopy}>
        <div className={styles.titleRow}>
          <h2 className={styles.heading}><span className={styles.label}>{problemLabel}</span>{language.fields?.title || problem.title}</h2>
          <OriginalButton language={language} className={styles.original} />
        </div>
        {SECTIONS.map((key) => text(key) && (
          <section key={key} className={styles.section}>
            {key !== "description" && <h3 className={styles.sectionLabel}>{t("section." + key)}</h3>}
            <MarkdownRenderer enableMath enableHighlight className={styles.markdown}>{text(key)!}</MarkdownRenderer>
          </section>
        ))}
        {samples.map((tc, i) => (
          <section key={i} className={styles.section}>
            <h3 className={styles.sectionLabel}>{t("section.sampleTestCases")} {i + 1}</h3>
            <SampleIO input={tc.input} output={tc.output} />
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
    </>
  );
}
