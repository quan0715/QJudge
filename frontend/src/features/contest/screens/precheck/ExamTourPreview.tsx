import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import type { ExamItem } from "../../types/exam.types";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { AppShell, PanelBar, PanelBarTitle, SplitView, ToolbarSpacer, useAppShellSidebar } from "@/shared/ui/kit";
import { ExamQuestionCard } from "../../components/exam/ExamQuestionCard";
import { CodingActions } from "../../components/coding/CodingActions";
import { ExamRailTarget } from "../../components/workspace/examRailTarget";
import { ExamAction, ExamTimeRing } from "../../components/workspace/ExamControls";
import { PaperCardHeader } from "../../components/workspace/ExamCardHeader";
import { StudentQuestionList } from "../../components/workspace/StudentQuestionList";
import sidebar from "../../components/workspace/StudentExamSidebar.module.scss";
import workspace from "../../components/workspace/StudentExamWorkspace.module.scss";
import code from "../../components/coding/CodingAnswerCard.module.scss";

const noop = () => {};
const none = new Set<string>();

function PreviewSidebar({ title, item }: { title: string; item: ExamItem }) {
  const { collapsed } = useAppShellSidebar();
  const { t } = useTranslation("contest");
  return <div className={sidebar.sidebar} data-collapsed={collapsed || undefined}>
    <div className={collapsed ? sidebar.collapsedHead : sidebar.cover}>
      {!collapsed && <time className={sidebar.clockValue}>--:--:--</time>}
      <ExamAction title={title} variant={collapsed ? "compact" : "sidebar"} handIn
        label={t("studentWorkspace.handIn.title", "交卷")} onClick={noop} />
    </div>
    <StudentQuestionList collapsed={collapsed} navigator={{
      items: [item], coding: item.kind === "coding", answeredIds: none, activeIndex: 0, onSelect: noop,
    }} />
  </div>;
}

/** Presentation components only. No active attempt, solver, autosave or network actions. */
export function ExamTourPreview({ coding, title }: { coding: boolean; title: string }) {
  const { t } = useTranslation("contest");
  const [rail, setRail] = useState<HTMLDivElement | null>(null);
  const wide = useMediaQuery("(min-width: 1280px)");
  const prompt = t(coding ? "precheck.tour.codePrompt" : "precheck.tour.prompt");
  const demo = t("precheck.tour.demo");
  const timer = t("precheck.tour.timer");
  const question: ExamQuestion = {
    id: "demo", contestId: "demo", questionType: "true_false", prompt, options: [],
    explanation: "", score: 1, order: 0, createdAt: "", updatedAt: "",
  };
  const item: ExamItem = coding
    ? { kind: "coding", data: { id: "demo", problemId: "demo", label: "A", title: demo } }
    : { kind: "question", data: question };
  return (
    <AppShell compactSidebar defaultCollapsed={!wide}
      sidebarBrand={<h2 className={sidebar.dockedTitle}>{title}</h2>}
      sidebar={<PreviewSidebar title={title} item={item} />}
      topBar={<div className={workspace.mobileBar}>
        <time data-exam-tour="clock" className={sidebar.clockValue}>--:--</time>
        <ExamAction variant="bar" title={title} label={t("studentWorkspace.handIn.title", "交卷")} handIn onClick={noop} />
      </div>}
      rail={<div className={workspace.rail}>
        <div className={sidebar.clock} data-exam-tour="clock" data-variant="widget">
          <ExamTimeRing label={timer} hover={timer} left={1} />
        </div>
        <div ref={setRail} />
      </div>}
    >
      <div className={workspace.card} data-exam-tour="answer">
        {coding ? (
          <SplitView className={code.split} defaultRatio={0.42} label={demo}
            start={<section className={code.statementPane}>
              <PanelBar inset="content"><PanelBarTitle>{demo}</PanelBarTitle></PanelBar>
              <article className={code.statement}><h2 className={code.heading}><span className={code.label}>A</span>{demo}</h2>{prompt}</article>
            </section>}
            end={<section className={code.right}>
              <PanelBar inset="content">
                <PanelBarTitle>{t("studentWorkspace.coding.code", "程式碼編輯器")}</PanelBarTitle>
                <ToolbarSpacer />
                <CodingActions rail={rail} problemLabel="A" title={demo} run={noop} submit={noop} test={noop} />
              </PanelBar>
              <pre className={code.statement}><code>print(1 + 2)</code></pre>
            </section>}
          />
        ) : (
          <ExamRailTarget.Provider value={rail}>
            <PaperCardHeader question={question} label="1" index={0} total={1} marked={false} select={noop} toggle={noop} />
            <ExamQuestionCard layout="answer" question={question} index={0} readOnly />
          </ExamRailTarget.Provider>
        )}
      </div>
    </AppShell>
  );
}
