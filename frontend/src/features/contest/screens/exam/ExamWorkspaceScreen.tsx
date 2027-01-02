import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { hasStartedExam, isContestManagerScopeRole, type ContestDetail } from "@/core/entities/contest.entity";
import { TeacherWorkspaceFrame } from "@/features/app/components/workspace/TeacherWorkspaceChrome";
import { ContestAdminProvider, ContestProvider, useContest, useContestAdmin } from "../../contexts";
import { defaultExamStep, examStepPath, isExamStep, legacyAdminStep, RETIRED_GRADE_STEP, retiredGradeSearch, type ExamStep } from "../../domain/examLifecycle";
import { resolveRetiredAdminQuery } from "../../domain/retiredAdminQuery";
import { getAttendanceProjectionPath, getClassroomContestDashboardPath, getExamPreviewPath } from "../../domain/contestRoutePolicy";
import { useAdminParticipantsPolling } from "../../hooks/useAdminParticipantsPolling";
import { useGradeAppeals } from "../../hooks/useGradeAppeals";
import { isOpenAppeal } from "../../domain/gradeAppeals";
import { useToast } from "@/shared/contexts";
import { PageLoading } from "@/shared/ui/PageLoading";
import { AppShell, Button, ConfirmDialog } from "@/shared/ui/kit";
import { ExamEditGuard } from "./ExamEditGuard";
import { ExamStepSkeleton } from "./ExamSkeletons";
import { ExamWorkspaceShellSkeleton } from "./ExamWorkspaceShellSkeleton";
import { ExamStepHeader } from "./ExamStepHeader";
import { ExamSidebar, ExamSidebarHeader } from "./ExamSidebar";
import { ExamTopBar, ExamMobileNav } from "./ExamTopBar";
import { ExamWorkspaceSlots } from "./ExamWorkspaceSlots";
import { StudentSpotlight } from "./students/StudentSpotlight";
import { useSpotlightShortcut } from "./students/useSpotlightShortcut";
import { isProctorLiveMode, resolveProctorView } from "./steps/proctor/proctorModel";
import { resultsPage } from "./steps/results/resultsPage";
import styles from "./ExamWorkspaceScreen.module.scss";

const SeatingWorkbench = lazy(() => import("./steps/seating/SeatingWorkbench"));
const ExportDialog = lazy(() => import("../../components/admin/ContestExportDialog"));
const steps = {
  compose: lazy(() => import("./steps/ComposeStep")), publish: lazy(() => import("./steps/PublishStep")),
  proctor: lazy(() => import("./steps/ProctorStep")),
  results: lazy(() => import("./steps/ResultsStep")),
};
const StudentDrawer = lazy(() => import("./students/StudentDrawer"));

/** Old addresses outside the steps: the student pages, now a drawer over the results. */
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
  const rollCall = !!contest.attendanceCheckEnabled && step === "proctor";
  useAdminParticipantsPolling(contest, rollCall ? 5000 : 10000,
    rollCall || (!!contest.seatingEnabled && step === "proctor" && params.get("view") === "seating"), rollCall);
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
  const [searching, setSearching] = useState(false);
  const openSearch = useCallback(() => {
    setSearching(true);
    if (!participantsLoaded) void refreshParticipants();
  }, [participantsLoaded, refreshParticipants]);
  useSpotlightShortcut(openSearch);
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  const { showToast } = useToast();
  const beforeLeave = useRef<(() => Promise<void>) | undefined>(undefined);
  const registerBeforeLeave = useCallback((flush: (() => Promise<void>) | undefined) => {
    beforeLeave.current = flush;
    return () => { if (beforeLeave.current === flush) beforeLeave.current = undefined; };
  }, []);
  const leaving = useRef(false);
  const started = participants.filter(hasStartedExam).length;
  const rosterFresh = participantsLoaded && !participantsStale;
  // Only a published exam past its start can have answers that an edit would affect.
  const attemptsPossible = contest.status !== "draft" && now >= start;
  const seating = !!contest.seatingEnabled && params.get("view") === "seating" && (step === "publish" || step === "proctor");
  const edit = !seating && (step === "compose" || step === "publish");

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

  // Grading folded into results; its old addresses open the view that took its place there.
  if (step === RETIRED_GRADE_STEP && !params.has("panel")) {
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, "results"), search: retiredGradeSearch(params, contest.contestType).toString(), hash }} />;
  }

  // Legacy panel links and unknown steps are sent to a step; the bare exam address opens the phase the exam is in.
  if (params.has("panel") || (step !== undefined && !isExamStep(step))) {
    const canonical = resolveRetiredAdminQuery(params, contest.contestType) ?? new URLSearchParams(params);
    const legacy = legacyAdminStep(canonical, contest.contestType);
    if (canonical.get("tab") === "clarifications") canonical.delete("tab");
    canonical.delete("panel");
    canonical.delete("workbench_mode");
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, legacy ?? (isExamStep(step) ? step : undefined)), search: canonical.toString(), hash }} />;
  }

  if (step === undefined && section !== "students") {
    const natural = defaultExamStep({
      status: contest.status, startMs: start, endMs: end, resultsPublished: Boolean(contest.resultsPublished),
    }, now);
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, natural), search: params.toString(), hash }} />;
  }

  if (section === "students") {
    return <Navigate replace to={{ pathname: examStepPath(classroomId, contest.id, "results"), search: studentId ? "student=" + encodeURIComponent(studentId) : "" }} />;
  }

  async function goTo(path: string, onSaved?: () => void) {
    if (leaving.current) return;
    leaving.current = true;
    try {
      await beforeLeave.current?.();
      onSaved?.();
      navigate(path);
    } catch (error) {
      // A failed save on the way out is a moment, not a state of the page: it shows as a toast, and the teacher stays put.
      showToast({ kind: "error", title: error instanceof Error && error.message ? error.message : t("examWorkspace.saveFailed") });
    } finally {
      leaving.current = false;
    }
  }
  function requestStep(next: ExamStep, view?: "seating", onSaved?: () => void) {
    if (next === step && !view) return onSaved?.();
    const path = examStepPath(classroomId, contest.id, next);
    void goTo(view ? path + "?view=" + view : path, onSaved);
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
  const current = step as ExamStep;
  const Step = steps[current];
  const previewPath = getExamPreviewPath(classroomId, contest.id);
  function openSaved(path: string) {
    if (!beforeLeave.current) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    // Reserve the tab within the click gesture. Never display an older plan on a failed save.
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      showToast({ kind: "error", title: t("rehearsal.popup") });
      return;
    }
    tab.opener = null;
    void beforeLeave.current().then(() => tab.location.replace(path)).catch((error) => {
      tab.close();
      showToast({ kind: "error", title: error instanceof Error ? error.message : t("examWorkspace.saveFailed") });
    });
  }
  const project = () => openSaved(getAttendanceProjectionPath(classroomId, contest.id));
  const rehearse = () => openSaved(previewPath);
  const page = step === "results" ? resultsPage(params, contest.contestType) : null;
  const gradeWorkbench = page === "work";
  const proctorLive = contest.cheatDetectionEnabled && step === "proctor" && isProctorLiveMode(params);
  const proctorView = step === "proctor" && !proctorLive ? resolveProctorView(params, contest.contestType, contest.attendancePatrol) : null;
  const proctorEvents = proctorView === "events";
  const submissions = page === "submissions" || proctorView === "submissions";
  const resultsTable = page === "table";
  const composing = step === "compose";
  const settingsView = step === "publish" && params.get("view") === "settings";
  const subView = seating ? "seating" : composing ? "compose" : settingsView ? "settings" : gradeWorkbench ? "work" : proctorLive ? "live" : proctorEvents ? "events"
    : proctorView === "patrol" ? "patrol" : submissions ? "submissions" : resultsTable ? "table" : "overview";

  return <ExamWorkspaceSlots.Provider value={{ actionHost, registerBeforeLeave, requestStep, now, openStudent: showStudent }}>
    <TeacherWorkspaceFrame>
      <AppShell
        topBar={<ExamTopBar contest={contest} onExport={() => setExportOpen(true)} />}
        sidebar={<ExamSidebar classroomId={classroomId} contest={contest} step={current} appeals={pendingAppeals} now={now}
          previewPath={previewPath} project={seating ? undefined : project} onRehearse={rehearse} requestStep={requestStep}
          view={subView} goTo={(path) => void goTo(path)} onExport={() => setExportOpen(true)} onSearch={openSearch} />}
        sidebarLabel={t("examWorkspace.overview.entries")}
        sidebarBrand={<ExamSidebarHeader classroomId={classroomId} contest={contest} />}
        // Grading folds before its list loads into the second level, so the sidebar does not jump.
        compactSidebar={gradeWorkbench || proctorLive || seating}
        mobileDrawer={
          <ExamMobileNav
            classroomId={classroomId}
            contest={contest}
            step={current}
            view={subView}
            now={now}
            appeals={pendingAppeals}
            requestStep={(next, onSaved) => requestStep(next, undefined, onSaved)}
            goTo={goTo}
            onExport={() => setExportOpen(true)}
            onSearch={openSearch}
          />
        }
      >
        <div className={styles.content}>
          {/* The grading list's own column heads and the question editor's bar are the card's header row; the sidebar already names them. */}
          {gradeWorkbench || composing ? (
            <h1 className={styles.hiddenTitle}>{t(composing ? "examWorkspace.sidebar.compose" : "examWorkspace.sidebar.gradeWorkbench")}</h1>
          ) : (
            <ExamStepHeader contest={contest} step={current}
              actions={<div ref={setActionHost} className={styles.actions} />}
              title={seating ? t("seating.title") : settingsView ? t("examWorkspace.sidebar.settings", "考試設定") : proctorLive ? t("examWorkspace.sidebar.liveProctor") : proctorEvents ? t("examWorkspace.sidebar.events")
                : proctorView === "patrol" ? t("patrol.mode")
                : submissions ? t("examWorkspace.sidebar.submissions") : resultsTable ? t("examWorkspace.sidebar.resultsTable") : undefined} />
          )}
          {rosterUnavailable && <div role="alert" className={styles.rosterError}>
            <span>{t("examWorkspace.editConfirm.rosterError")}</span>
            <Button disabled={retryingRoster} onClick={() => void retryRoster()}>{t("examWorkspace.editConfirm.retry")}</Button>
            <Button kind="ghost" onClick={cancelEdit}>{t("examWorkspace.editConfirm.cancel")}</Button>
          </div>}
          <ExamEditGuard active={guarded} onAttempt={requestEdit}>
            <Suspense fallback={<ExamStepSkeleton step={step} contestType={contest.contestType} />}>
              {/* Keyed by step so each step fades in when the teacher moves between them. */}
              <div key={current} className={styles.stepView} data-step={step}>
                {seating ? <SeatingWorkbench key={contest.id} contestId={contest.id} editing={step === "publish"}
                  onProject={project} /> : <Step contestId={contest.id} contest={contest} />}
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
        <StudentDrawer key={openedStudent} now={now} classroomId={classroomId} contest={contest} studentId={openedStudent}
          order={studentOrder} onSelect={(id) => showStudent(id)} onClose={() => showStudent(null)} />
      </Suspense>}
      {searching && <StudentSpotlight onSelect={showStudent} onClose={() => setSearching(false)} />}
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
  return <ContestAdminProvider contestId={contestId} loadEvents={step === "proctor"}>
    <Workspace contest={contest} classroomId={classroomId} section={section} />
  </ContestAdminProvider>;
}

export default function ExamWorkspaceScreen({ section }: { section?: Section } = {}) {
  const { contestId, classroomId } = useParams();
  if (!contestId || !classroomId) return <Navigate replace to="/classrooms" />;
  return <ContestProvider key={contestId} contestId={contestId} enableRuntimePolling={false} enableLiveMonitoring={false}>
    <AuthorizedExam classroomId={classroomId} contestId={contestId} section={section} />
  </ContestProvider>;
}
