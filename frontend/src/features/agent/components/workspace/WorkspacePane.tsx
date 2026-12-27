import { useEffect, useRef, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useEditorImpactData } from "@/features/contest/components/admin/examEditor/hooks/useEditorImpactData";
import { Button, EmptyState, Spinner } from "@/shared/ui/kit";
import type { OpenFinding } from "../../domain/findings";
import { isFocusLeft, QUESTION_PANEL } from "../../hooks/usePanes";
import type { ReviewNavigation } from "../../hooks/useReviewNavigation";
import type { Workspace, WorkspaceHandle } from "../../hooks/useWorkspace";
import { ManualQuestionEditor } from "./ManualQuestionEditor";
import { PaperTools } from "./PaperTools";
import { ProposalReview } from "./ProposalReview";
import { WorkspaceHeader, type WayBack } from "./WorkspaceHeader";
import { WorkspaceLink } from "./WorkspaceLink";
import styles from "./Workspace.module.scss";

interface WorkspacePaneProps {
  workspace: Workspace;
  /** What needs attention in the whole exam. */
  findings: readonly OpenFinding[];
  /** What the agent wants to change; null where nothing is reviewed. */
  navigation: ReviewNavigation | null;
  editorRef: Ref<WorkspaceHandle>;
  /** Takes the place of closing the exam. */
  way?: WayBack;
  /** Whether the editor holds text that only the teacher can get saved. */
  onNeedsTeacher?(isNeeded: boolean): void;
}

export function WorkspacePane({
  workspace,
  findings,
  navigation,
  editorRef,
  way,
  onNeedsTeacher,
}: WorkspacePaneProps) {
  const { t } = useTranslation("agent");
  const { examId, paper, question, labels, editorPath, leave } = workspace;
  const impact = useEditorImpactData(paper.answered && examId ? examId : undefined);
  const { refresh: refreshImpact } = impact;

  // Changes the agent made can have changed grades as well.
  const { revision } = paper;
  const revisionRef = useRef(revision);
  useEffect(() => {
    if (revisionRef.current === revision) return;
    revisionRef.current = revision;
    refreshImpact();
  }, [refreshImpact, revision]);

  const change = navigation?.shown ?? null;
  const landing = navigation?.landing ?? null;
  const sectionRef = useRef<HTMLElement>(null);
  const landedRef = useRef(landing);
  const changeId = change?.id;
  useEffect(() => {
    if (landing === null || landedRef.current === landing || landing.id !== changeId) return;
    landedRef.current = landing;
    const section = sectionRef.current;
    if (isFocusLeft() || section?.contains(document.activeElement)) section?.focus({ preventScroll: true });
  }, [changeId, landing]);

  const isStored = change === null || change.isListed;
  const questionProps = {
    group: isStored ? paper.groups.find(({ id }) => id === question?.groupId) : undefined,
    answerCounts: isStored && question ? impact.getCounts(question.id) : undefined,
    findings: isStored ? findings.filter(({ questionId }) => questionId === question?.id) : [],
  };

  let content;
  if (paper.status === "loading") {
    content = <Spinner className={styles.loading} size="lg" label={t("loading")} />;
  } else if (paper.status === "unavailable") {
    content = (
      <EmptyState
        variant="block"
        title={t("workspace.unavailable")}
        action={<Button onClick={() => void paper.reload().catch(() => undefined)}>{t("reload")}</Button>}
      />
    );
  } else if (navigation && change) {
    content = (
      <section
        ref={sectionRef}
        className={styles.question}
        aria-label={change.name}
        tabIndex={-1}
        {...QUESTION_PANEL}
      >
        <ProposalReview
          key={change.id}
          ref={editorRef}
          item={change}
          navigation={navigation}
          answered={paper.answered}
          {...questionProps}
        />
      </section>
    );
  } else if (!examId || !question) {
    content = <EmptyState variant="block" title={t("workspace.noQuestions")} />;
  } else {
    content = (
      // The same element as above, so that the focus stays when a review gives way to the editor.
      <section
        ref={sectionRef}
        className={styles.question}
        aria-label={t("workspace.question", { label: labels.get(question.id) })}
        tabIndex={-1}
        {...QUESTION_PANEL}
      >
        <ManualQuestionEditor
          key={`${question.id}:${paper.revision}`}
          ref={editorRef}
          contestId={examId}
          question={question}
          locked={paper.answered}
          outdated={paper.isOutdated(question.id)}
          reload={paper.reload}
          mustRead={paper.mustRead}
          showSaved={paper.showSaved}
          onGradesChanged={impact.refresh}
          onNeedsTeacher={onNeedsTeacher}
          documentEditor={
            editorPath && (
              <WorkspaceLink to={editorPath} leave={leave} className={styles.editorLink}>
                {t("workspace.openEditor")}
              </WorkspaceLink>
            )
          }
          {...questionProps}
        />
      </section>
    );
  }

  return (
    <div className={styles.pane}>
      <div className={styles.paperHead}>
        <WorkspaceHeader workspace={workspace} findings={findings} navigation={navigation} way={way} />
        <PaperTools key={examId} workspace={workspace} reviewing={!!navigation?.items.length} />
      </div>
      <div className={styles.body}>{content}</div>
    </div>
  );
}
