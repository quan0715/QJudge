import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { hasStartedExam, isContestManagerScopeRole, type ContestDetail } from "@/core/entities/contest.entity";
import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { AdminPanelRefreshProvider, ContestAdminProvider, ContestProvider, useContest, useContestAdmin } from "../../contexts";
import { examStepPath, isExamStep, legacyAdminStep, type ExamStep } from "../../domain/examLifecycle";
import { resolveRetiredAdminQuery } from "../../domain/retiredAdminQuery";
import { getClassroomContestDashboardPath } from "../../domain/contestRoutePolicy";
import { useAdminParticipantsPolling } from "../../hooks/useAdminParticipantsPolling";
import { useGradeAppeals } from "../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../domain/gradeAppeals";
import { PageLoading } from "@/shared/ui/PageLoading";
import { AppShell, Button, ConfirmDialog } from "@/shared/ui/kit";
import { ExamEditGuard } from "./ExamEditGuard";
import { ExamStepSkeleton } from "./ExamSkeletons";
import { ExamWorkspaceShellSkeleton } from "./ExamWorkspaceShellSkeleton";
import { ExamStepHeader, type ExamStepDrill } from "./ExamStepHeader";
import { ExamTopBar, ExamMobileNav } from "./ExamTopBar";
import { ExamWorkspaceSlots } from "./ExamWorkspaceSlots";
import { isGradeWorkbenchMode } from "./steps/grade/gradeModel";
import { isProctorLiveMode } from "./steps/proctor/proctorModel";
import styles from "./ExamWorkspaceScreen.module.scss";

const ExportDialog = lazy(() => import("../../components/admin/ContestExportDialog"));
const steps = {
  compose: lazy(() => import("./steps/ComposeStep")), publish: lazy(() => import("./steps/PublishStep")),
  proctor: lazy(() => import("./steps/ProctorStep")), grade: lazy(() => import("./steps/GradeStep")),
  results: lazy(() => import("./steps/ResultsStep")),
};
const OverviewStep = lazy(() => import("./steps/overview/OverviewStep"));
const StudentDrawer = lazy(() => import("./students/StudentDrawer"));

/** Old addresses outside the four steps: the student pages, now a drawer over the results. */
type Section = "students";

function Workspace({ contest, classroomId, section }: { contest: ContestDetail; classroomId: string; section?: Section }) {
  const { step, studentId } = useParams();
  const [params, setParams] = useSearchParams();
  const openedStudent = params.get("student");
  // The list a student was opened from, for moving to the next; a reload keeps the student but not the list.
  const [studentOrder, setStudentOrder] = useState<readonly string[]>([]);
  const { hash, pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation("contest");
  const { participants, participantsLoaded, participantsStale, refreshParticipants, initialLoading } = useContestAdmin();
  useAdminParticipantsPolling(contest);
  const [now, setNow] = useState(Date.now);
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  useEffect(() => {
    const next = [start, end].find((boundary) => boundary > now);
    if (!next) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2147483647, Math.max(0, next - Date.now())));
    return () => clearTimeout(timer);
  }, [start, end, now]);
  const appealable = contest.contestType === "paper_exam" && contest.status === "published" && now >= end;
  const [appealsKey, setAppealsKey] = useState(0);
  useEffect(() => {
    const refresh = () => setAppealsKey((key) => key + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const { appeals } = useGradeAppeals(contest.id, appealable && contest.resultsPublished, appealsKey);
  const pendingAppeals = appeals.filter(isOpenAppeal).length;
  const [exportOpen, setExportOpen] = useState(false);
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  const [saveError, setSaveError] = useState("");
  const beforeLeave = useRef<(() => Promise<void>) | undefined>(undefined);
  const registerBeforeLeave = useCallback((flush: (() => Promise<void>) | undefined) => {
    beforeLeave.current = flush;
    return () => { if (beforeLeave.current === flush) beforeLeave.current = undefined; };
  }, []);
  const leaving = useRef(false);
  // Settles a pending overview/step transition once the new page has been committed.
  const drawn = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    drawn.current?.();
    drawn.current = null;
  }, [step]);
  const started = participants.filter(hasStartedExam).length;
  const rosterFresh = participantsLoaded && !participantsStale;
  // Only a published exam past its start can have answers that an edit would affect.
  const attemptsPossible = contest.status !== "draft" && now >= start;
  const edit = step === "compose" || step === "publish";

  // Teachers may read an edit step freely; the first change on each visit to it asks once.
  const [approval, setApproval] = useState({ pathname, approved: false, pending: false });
  const attemptTarget = useRef<HTMLElement | null>(null);
  if (approval.pathname !== pathname) {
    setApproval({ pathname, approved: false, pending: false });
  } else if (edit && !approval.approved && !initialLoading && (!attemptsPossible || (rosterFresh && started === 0))) {
    // A later poll must not interrupt an editor that legitimately opened with no affected students.
    setApproval({ ...approval, approved: true, pending: false });
  }
  const guarded = edit && !approval.approved;
  const confirming = approval.pending && rosterFresh && started > 0;
  const rosterUnavailable = approval.pending && !rosterFresh;
  const [retryingRoster, setRetryingRoster] = useState(false);
  async function retryRoster() {
    setRetryingRoster(true);
    try { await refreshParticipants(); } finally { setRetryingRoster(false); }
  }

  // The bare exam address is its overview; legacy panel links and unknown steps are sent to a step or back to it.
  if (params.has("panel") || (step !== undefined && !isExamStep(step))) {
    const canonical = resolveRetiredAdminQuery(params, contest.contestType) ?? new URLSearchParams(params);
    const legacy = legacyAdminStep(canonical, contest.contestType);
    if (canonical.get("panel") === "clarifications") canonical.set("tab", "clarifications");
    canonical.delete("panel");
    canonical.delete("workbench_mode");
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, legacy ?? (isExamStep(step) ? step : undefined)), search: canonical.toString(), hash }} />;
  }

  if (section === "students") {
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, "results"), search: studentId ? "student=" + encodeURIComponent(studentId) : "" }} />;
  }

  async function goTo(path: string, morph = false) {
    if (leaving.current) return;
    leaving.current = true;
    try {
      await beforeLeave.current?.();
      setSaveError("");
      // Between the overview and a step the browser carries each entry tile into its header tab and back.
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (morph && document.startViewTransition && !reduced) {
        // The router renders the new page in a React transition, so wait for it to commit before the browser takes its snapshot.
        document.startViewTransition(() => new Promise<void>((resolve) => {
          drawn.current = resolve;
          navigate(path);
          window.setTimeout(resolve, 1500);
        }));
      } else {
        navigate(path);
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t("examWorkspace.saveFailed"));
    } finally {
      leaving.current = false;
    }
  }
  function requestStep(next: ExamStep | null) {
    if ((next ?? undefined) !== step) void goTo(examStepPath(classroomId, contest.id, next ?? undefined), !next !== !step);
  }
  function showStudent(id: string | null, order?: readonly string[]) {
    if (order) setStudentOrder(order);
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (id) next.set("student", id);
      else next.delete("student");
      return next;
    }, { replace: Boolean(openedStudent) });
  }
  const requestEdit = (target: HTMLElement) => {
    attemptTarget.current = target;
    setApproval((previous) => ({ ...previous, pending: true }));
  };
  const cancelEdit = () => {
    attemptTarget.current = null;
    setApproval((previous) => ({ ...previous, pending: false }));
  };
  const approveEdit = () => {
    setApproval((previous) => ({ ...previous, approved: true, pending: false }));
    const target = attemptTarget.current;
    attemptTarget.current = null;
    // Hand focus back so the teacher can keep typing where they started.
    window.setTimeout(() => target?.focus(), 0);
  };
  const Step = step ? steps[step] : OverviewStep;
  const previewPath = getClassroomContestDashboardPath(classroomId, contest.id) + "/exam-preview";
  let stepDrill: ExamStepDrill | undefined;
  if (step === "compose") {
    stepDrill = {
      backTo: examStepPath(classroomId, contest.id, "publish"),
      backLabel: t("examWorkspace.prepare.backToPrepare", "返回準備頁"),
      contextLabel: t("examWorkspace.prepare.questionsTileTitle", "試卷與出題工作台"),
      onBack: () => requestStep("publish"),
    };
  } else if (step === "grade" && isGradeWorkbenchMode(params, contest.contestType)) {
    stepDrill = {
      backTo: examStepPath(classroomId, contest.id, "grade"),
      backLabel: t("examWorkspace.grade.backToGrade", "返回批改頁"),
      contextLabel: t("examWorkspace.grade.workbenchTitle", "批改工作台"),
      onBack: () => void goTo(examStepPath(classroomId, contest.id, "grade")),
    };
  } else if (step === "proctor" && isProctorLiveMode(params)) {
    stepDrill = {
      backTo: examStepPath(classroomId, contest.id, "proctor"),
      backLabel: t("examWorkspace.proctor.backToProctor", "返回監考頁"),
      contextLabel: t("examWorkspace.proctor.liveTitle", "即時監考台"),
      onBack: () => void goTo(examStepPath(classroomId, contest.id, "proctor")),
    };
  }

  return <ExamWorkspaceSlots.Provider value={{ actionHost, registerBeforeLeave, requestStep, openStudent: showStudent }}>
    <TeacherWorkspaceFrame>
      <AppShell
        topBar={<ExamTopBar classroomId={classroomId} contest={contest} step={step ?? null} requestStep={requestStep} goTo={goTo} onExport={() => setExportOpen(true)} />}
        mobileDrawer={<ExamMobileNav classroomId={classroomId} contest={contest} step={step ?? null} requestStep={requestStep} goTo={goTo} onExport={() => setExportOpen(true)} />}
      >
        <div className={styles.content}>
          {step && <ExamStepHeader classroomId={classroomId} contest={contest} step={step} appeals={pendingAppeals}
            requestStep={requestStep} actions={<div ref={setActionHost} className={styles.actions} />} drill={stepDrill} />}
          {saveError && <div role="alert">{saveError}</div>}
          {rosterUnavailable && <div role="alert" className={styles.rosterError}>
            <span>{t("examWorkspace.editConfirm.rosterError")}</span>
            <Button disabled={retryingRoster} onClick={() => void retryRoster()}>{t("examWorkspace.editConfirm.retry")}</Button>
            <Button kind="ghost" onClick={cancelEdit}>{t("examWorkspace.editConfirm.cancel")}</Button>
          </div>}
          <ExamEditGuard active={guarded} onAttempt={requestEdit}>
            <Suspense fallback={<ExamStepSkeleton step={step} contestType={contest.contestType} />}>
              {/* Keyed by step so each step fades in when the teacher moves between them. */}
              <div key={step ?? "overview"} className={styles.stepView}>
                <Step contestId={contest.id} contest={contest} onExport={() => setExportOpen(true)}
                  onPreview={() => window.open(previewPath, "_blank", "noopener")}
                  onOpenSettings={() => requestStep("publish")} />
              </div>
            </Suspense>
          </ExamEditGuard>
        </div>
      </AppShell>
      <ConfirmDialog open={confirming} title={t("examWorkspace.editConfirm.title")}
        body={t("examWorkspace.editConfirm.body", { count: started })}
        cancelLabel={t("examWorkspace.editConfirm.cancel")} confirmLabel={t("examWorkspace.editConfirm.confirm")}
        onCancel={cancelEdit} onConfirm={approveEdit} />
      {openedStudent && <Suspense fallback={null}>
        <StudentDrawer classroomId={classroomId} contest={contest} studentId={openedStudent}
          order={studentOrder} onSelect={(id) => showStudent(id)} onClose={() => showStudent(null)} />
      </Suspense>}
      {exportOpen && <Suspense fallback={<PageLoading />}><ExportDialog open onClose={() => setExportOpen(false)} contest={contest} contestId={contest.id} /></Suspense>}
    </TeacherWorkspaceFrame>
  </ExamWorkspaceSlots.Provider>;
}

function AuthorizedExam({ classroomId, contestId, section }: { classroomId: string; contestId: string; section?: Section }) {
  const { contest, loading, error } = useContest();
  const { step } = useParams();
  const { t } = useTranslation("contest");
  if (!contest || contest.id !== contestId) {
    return loading ? <ExamWorkspaceShellSkeleton step={step} /> : <p role="alert">{error ?? t("examWorkspace.loadFailed")}</p>;
  }
  if (!contest.permissions?.canEditContest && !isContestManagerScopeRole(contest.currentUserRole)) {
    return <Navigate replace to={getClassroomContestDashboardPath(classroomId, contestId)} />;
  }
  return <ContestAdminProvider contestId={contestId} loadEvents={step === "proctor"} loadOverviewMetrics={false}>
    <Workspace contest={contest} classroomId={classroomId} section={section} />
  </ContestAdminProvider>;
}

export default function ExamWorkspaceScreen({ section }: { section?: Section } = {}) {
  const { contestId, classroomId } = useParams();
  if (!contestId || !classroomId) return <Navigate replace to="/classrooms" />;
  return <ContestProvider key={contestId} contestId={contestId} enableRuntimePolling={false} enableLiveMonitoring={false}>
    <AdminPanelRefreshProvider><AuthorizedExam classroomId={classroomId} contestId={contestId} section={section} /></AdminPanelRefreshProvider>
  </ContestProvider>;
}
