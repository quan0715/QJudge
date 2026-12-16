import { CodingActions } from "./CodingActions";
import { ConfirmDialog, PanelBar, PanelBarMeta, PanelBarTitle, SplitView, ToolbarSpacer } from "@/shared/ui/kit";
import { useToast } from "@/shared/contexts/ToastContext";
import { CodingOutputPane } from "./CodingOutputPane";
import { ExamRailTarget } from "../workspace/examRailTarget";
import { useContext, useEffect, useState, type ReactNode } from "react";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { useProgramTerminal } from "@/features/problems/hooks/useProgramTerminal";
import { useProblemSolver } from "@/features/problems/hooks/useProblemSolver";
import { useTranslation } from "react-i18next";
import { CodingStatement } from "./CodingStatement";
import { CodingEditorPane } from "./CodingEditorPane";
import styles from "./CodingAnswerCard.module.scss";

interface Props {
  problem: CodingProblemDetail;
  problemLabel: string;
  contestId: string;
  points?: number;
  disableCopy?: boolean;
  submissionDisabled?: boolean;
  testOnly?: boolean;
  draftStorage?: Pick<Storage, "getItem" | "setItem">;
  onAccepted?: (problemId: string) => void;
  renderSubmissions: () => ReactNode;
}

/** Each account, contest and problem gets its own solver session, so drafts never leak between them. */
export function CodingAnswerCard(props: Props) {
  const { user } = useAuth();
  const userId = user ? String(user.id) : null;
  return <Session key={JSON.stringify([userId, props.contestId, props.problem.id])} {...props} userId={userId} />;
}

function Session(props: Props & { userId: string | null }) {
  const { t } = useTranslation("contest");
  const { problem, problemLabel, points, disableCopy, testOnly, onAccepted, submissionDisabled } = props;
  const solver = useProblemSolver(props);
  const terminal = useProgramTerminal(problem.id, props.contestId, submissionDisabled);
  const run = () => {
    solver.setResultMode("terminal");
    if (terminal.active) terminal.stop();
    else terminal.start(solver.language, solver.code);
  };
  const [confirm, setConfirm] = useState(false);
  const { showToast } = useToast();
  const result = solver.executionState.result;
  const accepted = solver.executionState.status === "complete" && result?.type === "submit" && result.status === "AC";
  useEffect(() => {
    if (accepted) onAccepted?.(problem.id);
  }, [accepted, onAccepted, problem.id]);
  const error = solver.error || solver.executionState.error || result?.error;
  useEffect(() => {
    if (error) showToast({ kind: "error", title: error });
  }, [error, showToast]);
  const submit = () => {
    setConfirm(false);
    if (!submissionDisabled && !testOnly) void solver.submit();
  };
  const rail = useContext(ExamRailTarget);
  const actions = <CodingActions rail={rail} problemLabel={problemLabel} title={problem.title} testOnly={testOnly}
    active={terminal.active} run={run} runDisabled={!terminal.active && (submissionDisabled || !solver.code.trim())}
    submitDisabled={submissionDisabled || solver.submitting}
    submit={() => (solver.hasPendingSubmission ? setConfirm(true) : submit())}
    testDisabled={submissionDisabled || solver.testRunning} test={() => void solver.runTest()} />;
  const language = solver.languageOptions.find((option) => option.id === solver.language)?.label;
  return (
    <>
      {/* The same SplitView as the paper answer, with the same saved share, so both exams resize alike. */}
      <SplitView
        className={styles.split}
        label={t("studentWorkspace.resizeStatement", "調整題目區寬度")}
        defaultRatio={0.42}
        storageKey="edu_exam_statement_split"
        start={
          <section className={styles.statementPane}>
            <CodingStatement problem={problem} problemLabel={problemLabel} contestId={props.contestId} disableCopy={disableCopy}
              points={points} preview={testOnly} />
          </section>
        }
        end={
          /* On phones the editor bar also holds the actions. */
          <section className={styles.right}>
            <PanelBar inset="content">
              <PanelBarTitle>{t("studentWorkspace.coding.code", "程式碼編輯器")}</PanelBarTitle>
              {language && <PanelBarMeta>{language}</PanelBarMeta>}
              <ToolbarSpacer />
              {actions}
            </PanelBar>
            <SplitView
              className={styles.work}
              orientation="vertical"
              label={t("studentWorkspace.resizeOutput", "調整測試區高度")}
              storageKey="edu_exam_output_split"
              defaultRatio={0.62}
              minRatio={0.25}
              maxRatio={0.85}
              start={
                <section className={styles.editorPane}>
                  <CodingEditorPane solver={solver} />
                </section>
              }
              end={<CodingOutputPane solver={solver} terminal={terminal} renderSubmissions={props.renderSubmissions} />}
            />
          </section>
        }
      />
      <ConfirmDialog
        open={confirm}
        title={t("studentWorkspace.coding.pending")}
        body={t("studentWorkspace.coding.again")}
        confirmLabel={t("studentWorkspace.coding.confirm", "確定繳交")}
        cancelLabel={t("common:button.cancel")}
        onConfirm={submit}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}
