import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, ChevronUp, Close, Meter } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { PanelBar, PanelBarTitle, ToolbarDivider, ToolbarSegment, ToolbarSpacer } from "@/shared/ui/kit";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { ShortAnswerGroups } from "./ShortAnswerGroups";
import { isScored, rateTone, type ResultsQuestion } from "./resultsModel";
import styles from "./QuestionDetail.module.scss";

const DASH = "—";

function Breakdown({ question }: { question: ResultsQuestion }) {
  const { t } = useTranslation("contest");
  if (question.answerGroups) return <ShortAnswerGroups groups={question.answerGroups} />;
  const total = question.respondents ?? question.distribution.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className={styles.distribution}>
      {question.distribution.map((row) => {
        const share = total ? row.count / total : 0;
        return (
          <Meter
            key={row.label}
            wide
            label={row.correct ? row.label + " ✓" : row.label}
            aria-label={row.correct ? `${row.label} · ${t("statistics.correctAnswer")}` : undefined}
            ratio={share}
            emphasis={row.correct}
            tone={row.correct ? "success" : row.tone}
            value={Math.round(share * 100) + "%"}
          />
        );
      })}
    </div>
  );
}

type DetailProps = { question: ResultsQuestion; previous?: ResultsQuestion; next?: ResultsQuestion; onShow(id: string | null): void };

export function QuestionDetail({ question, previous, next, onShow }: DetailProps) {
  const { t } = useTranslation("contest");
  const kind = useQuestionTypeLabel()(question.kind);
  const tone = rateTone(isScored(question) ? question.rate : null);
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
              {isScored(question)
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
