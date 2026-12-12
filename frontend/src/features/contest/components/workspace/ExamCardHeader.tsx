import { useContext, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { ExamRailTarget } from "./examRailTarget";
import { ExamRailActions } from "./ExamRailActions";
import { AppShellRailButton, FlushToolbar, PanelBar, PanelBarMeta, PanelBarTitle, ToolbarSpacer, ToolbarSegment } from "@/shared/ui/kit";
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
    <PanelBar inset="content" className={styles.bar}>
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
  const rail = useContext(ExamRailTarget);
  const title = t("studentWorkspace.question", "第 " + label + " 題", { label });
  const controls = [
    { name: t("answering.mark.toggle"), icon: marked ? FlagFilled : Flag, onClick: toggle, pressed: marked },
    { name: t("answering.navigation.prevQuestion"), icon: ChevronLeft, onClick: () => select(index - 1), disabled: index === 0 },
    { name: t("answering.navigation.nextQuestion"), icon: ChevronRight, onClick: () => select(index + 1), disabled: index + 1 >= total },
  ].map(({ name, icon: Icon, onClick, pressed, disabled }) => {
    const props = { "aria-label": name, "aria-pressed": pressed, onClick, disabled, className: pressed ? styles.marked : undefined };
    return rail ? (
      <AppShellRailButton key={name} label={name} selected={pressed} onClick={onClick} disabled={disabled}
        className={props.className} icon={<Icon size={18} aria-hidden="true" />} />
    ) : (
      <ToolbarSegment key={name} square {...props}><Icon /></ToolbarSegment>
    );
  });

  return (
    <>
      <ExamCardHeader title={title} meta={meta} preview={preview} status={status} actions={rail ? null : controls} />
      {rail && createPortal(
        <ExamRailActions label={label} title={meta}>{controls}</ExamRailActions>,
        rail,
      )}
    </>
  );
}
