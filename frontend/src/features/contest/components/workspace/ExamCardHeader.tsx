import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FlushToolbar, PanelBar, PanelBarMeta, PanelBarTitle, ToolbarSpacer, ToolbarSegment } from "@/shared/ui/kit";
import { ChevronLeft, ChevronRight, Flag, FlagFilled } from "@carbon/icons-react";
import { useQuestionTypeLabel } from "@/shared/ui/questionType";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import styles from "./ExamCardHeader.module.scss";

type HeaderProps = {
  title: ReactNode;
  meta?: ReactNode;
  status?: ReactNode;
  preview?: boolean;
  actions?: ReactNode;
};

export function ExamCardHeader({ title, meta, status, preview, actions }: HeaderProps) {
  const { t } = useTranslation("contest");
  return (
    <PanelBar className={styles.bar}>
      <PanelBarTitle className={styles.title}>{title}</PanelBarTitle>
      {meta && <PanelBarMeta>{meta}</PanelBarMeta>}
      {preview && <span className={styles.preview}>{t("studentWorkspace.preview", "預覽")}</span>}
      <ToolbarSpacer />
      {status && <span className={styles.status}>{status}</span>}
      {actions && <FlushToolbar label={t("studentWorkspace.questions")}>{actions}</FlushToolbar>}
    </PanelBar>
  );
}

type PaperHeaderProps = {
  question: ExamQuestion;
  label: string;
  index: number;
  total: number;
  select: (index: number) => void;
  marked: boolean;
  toggle: () => void;
  preview?: boolean;
  status?: ReactNode;
};

export function PaperCardHeader({ question, label, index, total, select, marked, toggle, preview, status }: PaperHeaderProps) {
  const { t } = useTranslation("contest");
  const type = useQuestionTypeLabel();
  const meta = type(question.questionType) + " · " + t("studentWorkspace.points", question.score + " 分", { points: question.score });
  return (
    <ExamCardHeader
      title={t("studentWorkspace.question", "第 " + label + " 題", { label })}
      meta={meta}
      preview={preview}
      status={status}
      actions={
        <>
          <ToolbarSegment square aria-label={t("answering.mark.toggle")} aria-pressed={marked} onClick={toggle}
            className={marked ? styles.marked : undefined}>
            {marked ? <FlagFilled /> : <Flag />}
          </ToolbarSegment>
          <ToolbarSegment square aria-label={t("answering.navigation.prevQuestion")} disabled={index === 0}
            onClick={() => select(index - 1)}>
            <ChevronLeft />
          </ToolbarSegment>
          <ToolbarSegment square aria-label={t("answering.navigation.nextQuestion")} disabled={index + 1 >= total}
            onClick={() => select(index + 1)}>
            <ChevronRight />
          </ToolbarSegment>
        </>
      }
    />
  );
}
