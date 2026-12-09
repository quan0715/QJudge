import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, ChevronUp, Close } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { PanelBar, PanelBarTitle, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { MeterRow } from "./MeterRow";
import { ShortAnswerGroups } from "./ShortAnswerGroups";
import { questionAnchor, rateTone, sortOverview, type OverviewSort, type ResultsQuestion } from "./resultsModel";
import styles from "./ResultsOverview.module.scss";

const SORTS: OverviewSort[] = ["rate", "order", "unanswered", "zero"];
const DASH = "—";

/** One-line preview text: code fences dropped, whitespace collapsed, code itself kept. */
const previewText = (markdown: string) => markdown.replace(/```[\w-]*|~~~[\w-]*/g, " ").replace(/\s+/g, " ").trim();

function useKindLabel() {
  const label = useQuestionTypeLabel();
  return (question: ResultsQuestion) => label(question.kind);
}

const scored = (question: ResultsQuestion) => question.counted && question.average !== null && question.rate !== null;

function QuestionRow({ question, open, onOpen }: { question: ResultsQuestion; open: boolean; onOpen(): void }) {
  const { t } = useTranslation("contest");
  const kind = useKindLabel()(question);
  const preview = previewText(question.prompt);
  const rate = scored(question) ? question.rate : null;
  const tone = rateTone(rate);
  return (
    <li id={questionAnchor(question.id)}>
      <button type="button" className={styles.row} aria-current={open || undefined} aria-haspopup="dialog"
        aria-label={question.label + " " + (preview || kind)} onClick={onOpen}>
        <span className={styles.number}>{question.label}</span>
        <span className={styles.body}>
          <span className={styles.prompt}>{preview || kind}</span>
          <span className={styles.meta}>
            <span>{kind}</span>
            <span>{t("examWorkspace.results.answeredCount", { count: question.answered })}</span>
            {question.unanswered > 0 && (
              <span>{t("examWorkspace.results.unansweredCount", { count: question.unanswered })}</span>
            )}
            {question.zero > 0 && (
              <span>{t("examWorkspace.results.zeroCount", { count: question.zero })}</span>
            )}
          </span>
        </span>
        <span className={styles.average}>
          {rate === null ? DASH : formatScoreCompact(question.average as number) + " / " + formatScoreCompact(question.maxScore)}
        </span>
        <span className={styles.bar} data-tone={tone} aria-hidden="true">
          {rate !== null && <i style={{ width: Math.min(1, Math.max(0, rate)) * 100 + "%" }} />}
        </span>
        <span className={styles.rate} data-tone={tone}>{rate === null ? DASH : Math.round(rate * 100) + "%"}</span>
      </button>
    </li>
  );
}

function Breakdown({ question }: { question: ResultsQuestion }) {
  if (question.answerGroups) return <ShortAnswerGroups groups={question.answerGroups} />;
  const total = question.respondents ?? question.distribution.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className={styles.distribution}>
      {question.distribution.map((row) => {
        const share = total ? row.count / total : 0;
        return <MeterRow key={row.label} wide label={row.correct ? row.label + " ✓" : row.label} ratio={share}
          correct={row.correct} pending={row.pending} tone={row.tone} value={Math.round(share * 100) + "%"} />;
      })}
    </div>
  );
}

type DetailProps = { question: ResultsQuestion; previous?: ResultsQuestion; next?: ResultsQuestion; onShow(id: string | null): void };

function QuestionDetail({ question, previous, next, onShow }: DetailProps) {
  const { t } = useTranslation("contest");
  const kind = useKindLabel()(question);
  const tone = rateTone(scored(question) ? question.rate : null);
  return (
    <Dialog.Root open modal={false} onOpenChange={(open) => { if (!open) onShow(null); }}>
      <Dialog.Portal>
        <Dialog.Content className={styles.panel} aria-describedby={undefined}
          onInteractOutside={(event) => {
            // Picking another row swaps the panel's question instead of closing it.
            if (event.target instanceof Element && event.target.closest("[data-results-list]")) event.preventDefault();
          }}>
          <PanelBar>
            <Dialog.Title asChild>
              <PanelBarTitle><span className={styles.titleNumber}>{question.label}</span>{kind}</PanelBarTitle>
            </Dialog.Title>
            <ToolbarSpacer />
            <ToolbarSegment square disabled={!previous} aria-label={t("examWorkspace.results.previousQuestion")}
              onClick={() => previous && onShow(previous.id)}><ChevronUp size={16} aria-hidden="true" /></ToolbarSegment>
            <ToolbarSegment square disabled={!next} aria-label={t("examWorkspace.results.nextQuestion")}
              onClick={() => next && onShow(next.id)}><ChevronDown size={16} aria-hidden="true" /></ToolbarSegment>
            <ToolbarDivider />
            <ToolbarSegment square aria-label={t("examWorkspace.results.closeDetail")} onClick={() => onShow(null)}>
              <Close size={16} aria-hidden="true" />
            </ToolbarSegment>
          </PanelBar>
          <div className={styles.panelBody} key={question.id}>
            <p className={styles.panelAverage} data-tone={tone}>
              {scored(question)
                ? t("examWorkspace.results.averageLine", {
                    average: formatScoreCompact(question.average as number),
                    max: formatScoreCompact(question.maxScore),
                    rate: Math.round((question.rate as number) * 100),
                  })
                : DASH}
            </p>
            <p className={styles.panelMeta}>
              {[t("examWorkspace.results.answeredCount", { count: question.answered }),
                t("examWorkspace.results.unansweredCount", { count: question.unanswered }),
                t("examWorkspace.results.zeroCount", { count: question.zero })].join(" · ")}
            </p>
            {question.prompt && (
              <section className={styles.panelSection}>
                <h3>{t("examWorkspace.results.promptTitle")}</h3>
                <div className={styles.fullPrompt}><MarkdownRenderer enableMath>{question.prompt}</MarkdownRenderer></div>
              </section>
            )}
            <section className={styles.panelSection}>
              <h3>{t("examWorkspace.results.distributionTitle")}</h3>
              <Breakdown question={question} />
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type ResultsOverviewProps = {
  questions: ResultsQuestion[];
  /** Set by another view to open one question; a new object reopens the same question. */
  focus: { id: string } | null;
};

/** One row per question with its score rate as the only chart; a side panel holds the full breakdown. */
export function ResultsOverview({ questions, focus }: ResultsOverviewProps) {
  const { t } = useTranslation("contest");
  const [sort, setSort] = useState<OverviewSort>("rate");
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    if (focus) setOpenId(focus.id);
  }, [focus]);
  const rows = useMemo(() => sortOverview(questions, sort), [questions, sort]);
  const index = rows.findIndex((question) => question.id === openId);
  return (
    <div className={styles.overview}>
      <div className={styles.sorts} role="group" aria-label={t("examWorkspace.results.sortLabel")}>
        {SORTS.map((key) => (
          <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>
            {t("examWorkspace.results.sort." + key)}
          </button>
        ))}
      </div>
      <div className={styles.head} aria-hidden="true">
        <span />
        <span>{t("examWorkspace.results.columnQuestion")}</span>
        <span className={styles.average}>{t("examWorkspace.results.columnAverage")}</span>
        <span />
        <span className={styles.rate}>{t("examWorkspace.results.columnRate")}</span>
      </div>
      <ol className={styles.list} data-results-list>
        {rows.map((question) => (
          <QuestionRow key={question.id} question={question} open={question.id === openId} onOpen={() => setOpenId(question.id)} />
        ))}
      </ol>
      {index >= 0 && (
        <QuestionDetail question={rows[index]} previous={rows[index - 1]} next={rows[index + 1]} onShow={setOpenId} />
      )}
    </div>
  );
}
