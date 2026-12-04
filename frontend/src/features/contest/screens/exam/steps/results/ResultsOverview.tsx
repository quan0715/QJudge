import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getQuestionTypeLabel } from "@/features/contest/constants/examLabels";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { MeterRow } from "./MeterRow";
import { ShortAnswerGroups } from "./ShortAnswerGroups";
import { questionAnchor, type ResultsQuestion } from "./resultsModel";
import styles from "./ResultsOverview.module.scss";

const LOW_RATE = 0.4;

/** Two-line preview text: code fences dropped, whitespace collapsed, code itself kept. */
const previewText = (markdown: string) => markdown.replace(/```[\w-]*|~~~[\w-]*/g, " ").replace(/\s+/g, " ").trim();

function Prompt({ text }: { text: string }) {
  const { t } = useTranslation("contest");
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !open) setClamped(element.scrollHeight > element.clientHeight + 1);
  }, [text, open]);
  if (!text) return null;
  return <>
    {open
      ? <div className={styles.fullPrompt}><MarkdownRenderer enableMath>{text}</MarkdownRenderer></div>
      : <p ref={ref} className={styles.prompt}>{previewText(text)}</p>}
    {(clamped || open) && (
      <button type="button" className={styles.more} onClick={() => setOpen((value) => !value)}>
        {t(open ? "examWorkspace.results.collapsePrompt" : "examWorkspace.results.expandPrompt")}
      </button>
    )}
  </>;
}

function QuestionSection({ question, highlighted }: { question: ResultsQuestion; highlighted: boolean }) {
  const { t } = useTranslation("contest");
  const total = question.respondents ?? question.distribution.reduce((sum, row) => sum + row.count, 0);
  const kind = question.kind === "coding" ? t("examWorkspace.results.kindCoding") : getQuestionTypeLabel(question.kind);
  return (
    <section id={questionAnchor(question.id)} className={styles.question} data-highlight={highlighted}>
      <div>
        <p className={styles.meta}>
          <span className={styles.number}>{question.label}</span>
          {kind} · {t("examWorkspace.results.answeredCount", { count: question.answered })}
        </p>
        <p className={styles.average} data-low={question.rate !== null && question.rate < LOW_RATE || undefined}>
          {question.counted && question.average !== null && question.rate !== null
            ? t("examWorkspace.results.averageLine", {
                average: formatScoreCompact(question.average),
                max: formatScoreCompact(question.maxScore),
                rate: Math.round(question.rate * 100),
              })
            : "—"}
        </p>
        <Prompt text={question.prompt} />
      </div>
      {question.answerGroups ? <ShortAnswerGroups groups={question.answerGroups} /> : (
        <div className={styles.distribution}>
          {question.distribution.map((row) => {
            const share = total ? row.count / total : 0;
            return <MeterRow key={row.label} wide label={row.correct ? row.label + " ✓" : row.label} ratio={share}
              correct={row.correct} pending={row.pending} value={Math.round(share * 100) + "%"} />;
          })}
        </div>
      )}
    </section>
  );
}

/** Every question on one page: its numbers on the left and how the class answered on the right. */
export function ResultsOverview({ questions, highlightId }: { questions: ResultsQuestion[]; highlightId: string | null }) {
  return (
    <div className={styles.overview}>
      {questions.map((question) => <QuestionSection key={question.id} question={question} highlighted={question.id === highlightId} />)}
    </div>
  );
}
