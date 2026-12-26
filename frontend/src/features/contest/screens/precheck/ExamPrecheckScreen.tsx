import { Time, Laptop, Screen, Video, WarningAltFilled, Avatar, ChevronLeft, ArrowRight, Button, Choice, WizardLayout } from "@popcornt/ui";
import { useContestPolling } from "../../hooks/useContestPolling";
import { usePrecheckEnvironment } from "./usePrecheckEnvironment";
import { PrecheckChecklist, CapturePreview, PrecheckActionIcon } from "./PrecheckChecklist";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { formatEntryTime } from "../../domain/examOverview";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OriginalButton } from "@/shared/ui/questionLanguage/OriginalButton";
import { useQuestionLanguage } from "@/shared/ui/questionLanguage/useQuestionLanguage";
import { useTranslation } from "react-i18next";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { Notice } from "@/shared/ui/kit";
import { isExamFullscreen } from "../../anticheat/fullscreenAdapter";
import { useExamSessionFlow } from "@/features/contest/hooks/useExamSessionFlow";
import {
  markExamPrecheckPassed,
  hasExamPrecheckPassed,
  syncExamPrecheckGateByStatus,
} from "@/features/contest/anticheat/examPrecheckGate";
import {
  getClassroomContestAdminPath,
  getClassroomContestDashboardPath,
  getExamPreviewSolvePath,
} from "@/features/contest/domain/contestRoutePolicy";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import {
  checkLabels,
  eligibilityChecks,
  type PreflightValidationFailure,
  groupEligibilityChecks,
  groupEnvironmentChecks,
  environmentRowId,
  runStartPreflightValidation,
} from "./precheckEnvironment";
import { useContestAnticheatConfig } from "@/features/contest/hooks/useContestAnticheatConfig";
import {
  buildExamEntryDeviceMetadata,
  detectAnticheatCapability,
  resolveDeviceMonitoringPlan,
} from "@/features/contest/domain/anticheatModulePolicy";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { ExamStartSequence } from "./ExamStartSequence";
import { EntryAttribution, ExamEntry, EntryPreferences } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

interface ExamPrecheckScreenProps {
  preview?: boolean;
}

const steps = ["identity", "rules", "environment", "confirm"] as const;
type PreparationStep = typeof steps[number];

const ExamPrecheckScreen: React.FC<ExamPrecheckScreenProps> = ({ preview = false }) => {
  const { t, i18n } = useTranslation(["contest", "common"]);
  const { user } = useAuth();
  const displayName = user?.profile?.display_name?.trim() || user?.username;
  const identity = user && displayName && (
    <div className={styles.candidate} role="group" aria-label={t("precheck.candidate")}>
      <Avatar name={displayName} url={user.profile?.avatar_url || undefined} identity={user.username} size="lg" decorative />
      <div>
        <strong>{displayName}</strong>
        {displayName !== user.username && <span data-handle="">@{user.username}</span>}
        {user.email && <p>{user.email}</p>}
      </div>
    </div>
  );
  const compact = useMediaQuery("(max-width: 46rem)");
  const navigate = useNavigate();
  const { classroomId } = useParams<{ classroomId?: string }>();
  const { contestId, contest, loading, error, startSession, refreshContest } =
    useExamSessionFlow();
  const effectiveClassroomId = classroomId || contest?.boundClassroomId || undefined;
  const { config: anticheatConfig, refresh: refreshAnticheatConfig } = useContestAnticheatConfig(contestId);

  const capability = detectAnticheatCapability();
  // A teacher's preview follows the exam's own settings, which carry unsaved edits; the stored config lags them.
  const monitoringPlan = resolveDeviceMonitoringPlan(
    capability,
    (preview ? contest?.webcamRequired : undefined) ??
      anticheatConfig?.integrityRun?.webcamRequired ??
      anticheatConfig?.webcamRequired ??
      contest?.webcamRequired ??
      false,
  );
  const entryDeviceMetadata = buildExamEntryDeviceMetadata(capability, monitoringPlan);
  const entrySourceLabel = monitoringPlan.sources.webcam.enabled
    ? t("precheck.bothSources")
    : t("precheck.screenSource");
  // The answering entry differs per contest type (coding needs a problemId,
  // paper exam does not). Ask the type module instead of hardcoding /solve.
  const getPostPrecheckRoute = useCallback(() => {
    if (!contestId || !effectiveClassroomId) return "";
    if (preview) {
      return getExamPreviewSolvePath(effectiveClassroomId, contestId);
    }
    return getContestTypeModule(contest?.contestType).getAnsweringEntryPath(
      contestId,
      // Route param wins over the payload so a contest fetched without
      // boundClassroomId still resolves inside the classroom we came from.
      contest ? { ...contest, boundClassroomId: effectiveClassroomId } : contest,
    );
  }, [contest, contestId, effectiveClassroomId, preview]);

  const canScan = !contest?.attendanceProctorOnly && !!contest?.attendanceStatus?.canCheckIn;
  const handleBackToDashboard = useCallback(() => {
    if (!contestId) return;
    if (!effectiveClassroomId) {
      navigate("/classrooms");
      return;
    }
    if (preview) {
      navigate(`${getClassroomContestAdminPath(effectiveClassroomId, contestId)}/publish`);
      return;
    }
    const home = getClassroomContestDashboardPath(effectiveClassroomId, contestId);
    navigate(canScan ? home + "/attendance/scan?purpose=check_in" : home);
  }, [canScan, contestId, effectiveClassroomId, navigate, preview]);

  const [acceptedCapture, setAcceptedCapture] = useState<string | null>(null);
  const [acceptedRules, setAcceptedRules] = useState<string | null>(null);
  const captureKey = JSON.stringify([contestId, user?.username, monitoringPlan.sources.screenShare.enabled, monitoringPlan.sources.webcam.enabled]);
  const instructionLanguage = useQuestionLanguage(contest?.instructionTranslation, "instructions", contest?.id ?? "");
  const hasRules = Boolean(contest?.rules?.trim());
  const rulesKey = JSON.stringify([captureKey, contest?.rules]);
  const captureAgreed = acceptedCapture === captureKey;
  const resuming = !preview && (contest?.examStatus === "in_progress" || contest?.examStatus === "paused");
  const agreed = acceptedRules === rulesKey;
  const consentComplete = resuming || (captureAgreed && agreed);
  const [currentStep, setCurrentStep] = useState<PreparationStep>("identity");
  const [startedContestId, setStartedContestId] = useState<string | null>(null);
  const labelsByStatus = checkLabels(t);
  const [preparing, setPreparing] = useState(false);
  const [startGuardError, setStartGuardError] = useState<string | null>(null);
  const {
    envChecks, envTestRunning, nextCheck, sharingPassed, cameraPassed,
    resetEnvironment, runEnvironmentChecks, failCheck,
  } = usePrecheckEnvironment({
    contestId, preview, preparing, requirements: monitoringPlan.precheck,
    active: currentStep === "environment" && monitoringPlan.allowed,
  });
  const envAllPass = !nextCheck;
  const activeId = nextCheck ? environmentRowId(nextCheck.id) : "fullscreen";

  // A change of candidate or required sources invalidates the previous grant.
  useEffect(() => {
    if (acceptedCapture === null || captureAgreed) return;
    setAcceptedCapture(null);
    setAcceptedRules(null);
    resetEnvironment();
    setStartGuardError(null);
  }, [acceptedCapture, captureAgreed, resetEnvironment]);

  // Keep precheck-gate in sync with server status.
  useEffect(() => {
    if (preview || !contest || !contestId) return;
    // Do not clear gate on precheck mount to avoid redirect loops.
    // Fresh-attempt reset is handled at dashboard start action.
    syncExamPrecheckGateByStatus(contestId, contest.examStatus);
  }, [contest, contestId, preview]);

  useEffect(() => {
    if (preview || !contestId || !contest) return;
    if (contest.examStatus !== "in_progress") return;
    if (!hasExamPrecheckPassed(contestId)) return;
    navigate(getPostPrecheckRoute(), { replace: true });
  }, [contest, contestId, getPostPrecheckRoute, navigate, preview]);

  const entryInitialized = useRef<string | null>(null);
  const checks = contest ? eligibilityChecks(t, contest, preview) : [];
  const eligible = !!contest && checks.every(item => item.status === "pass");
  useEffect(() => {
    if (!contest || entryInitialized.current === contest.id) return;
    entryInitialized.current = contest.id;
    if (resuming && eligible) setCurrentStep("environment");
  }, [contest, resuming, eligible]);

  const needsAttendance = checks.some(item => item.id === "attendance" && item.status === "fail");
  useContestPolling(async () => { await refreshContest(); }, { intervalMs: needsAttendance ? 3000 : undefined });

  // Keep the next action visible inside the checklist as previews expand.
  const activeRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (currentStep !== "environment" || envTestRunning) return;
    // The preview attaches its stream after mount. Measure once it occupies space.
    const frame = requestAnimationFrame(() => {
      activeRow.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [currentStep, envTestRunning, nextCheck?.id, nextCheck?.status, preparing]);

  const startExam = async () => {
    if (!eligible || !consentComplete || !monitoringPlan.allowed || !envAllPass) {
      setPreparing(false);
      return;
    }
    const retry = (failure: PreflightValidationFailure) => {
      failCheck(failure);
      setStartGuardError(failure.detail);
      setCurrentStep("environment");
      setPreparing(false);
    };
    const { failure, observation, checkedAt } = await runStartPreflightValidation(t, monitoringPlan.precheck);
    if (failure) return retry(failure);

    const started =
      preview ||
      startedContestId === contestId ||
      await startSession({
        precheck: {
          ...observation,
          policy_version: anticheatConfig?.integrityRun?.registrySnapshot?.version,
          checks: envChecks.map((item) => ({ id: item.id, status: item.status })),
          device: entryDeviceMetadata,
        },
        precheck_client_occurred_at_ms: checkedAt,
      });
    if (!started || !contestId) { setPreparing(false); return; }
    if (!preview) {
      setStartedContestId(contestId);
    }
    if (!isExamFullscreen()) {
      return retry({ checkId: "fullscreen", detail: t("precheck.environment.errors.fullscreenFailed") });
    }
    if (!preview) markExamPrecheckPassed(contestId);
    navigate(getPostPrecheckRoute(), { replace: preview });
  };

  useEffect(() => {
    if (preparing || currentStep === "identity") return;
    if (!eligible || (!resuming && !captureAgreed)) {
      setCurrentStep("identity");
    } else if (currentStep !== "rules" && !resuming && !agreed) {
      setCurrentStep("rules");
    } else if (currentStep === "confirm" && (!envAllPass || !monitoringPlan.allowed)) {
      setCurrentStep("environment");
    }
  }, [currentStep, preparing, resuming, captureAgreed, agreed, eligible, envAllPass, monitoringPlan.allowed]);

  if (preparing) {
    return <ExamStartSequence title={contest?.name ?? ""} coding={contest?.contestType === "coding"}
      onStart={startExam} />;
  }

  const exam = contest?.name || t("precheck.title");
  const answerTime = contest && formatEntryTime(contest, i18n.language, t("studentWorkspace.overview.info.minutes"));
  const notices = (
    <>
      {error && (
        <Notice
          tone="danger"
          title={t("common:error.title")}
          description={error}
          style={{ marginBottom: "var(--pt-space-4)" }}
        />
      )}
      {startGuardError && (
        <Notice
          tone="danger"
          title={t("common:error.validationFailed")}
          description={startGuardError}
          style={{ marginBottom: "var(--pt-space-4)" }}
        />
      )}
    </>
  );

  const continuing = !preview && (resuming || startedContestId === contestId);
  const index = steps.indexOf(currentStep);
  const questionCount = contest?.contestType === "coding" ? contest.problems.length : contest?.examQuestionsCount;
  const details = contest && (
    <dl className={styles.time}>
      <div>
        <dt className="pt-sr-only">{t("precheck.format")}</dt>
        <dd>{t(contest.contestType === "coding" ? "studentWorkspace.overview.info.coding" : "studentWorkspace.overview.info.paper")}</dd>
      </div>
      {answerTime && (
        <div>
          <dt><Time size={16} aria-hidden="true" /><span className="pt-sr-only">{t("dashboard.answerTime")}</span></dt>
          <dd>{answerTime}</dd>
        </div>
      )}
    </dl>
  );

  return (
    <ExamEntry>
      <div className={styles.preparation}>
        <div className={styles.preferences}><EntryPreferences /></div>
        <WizardLayout
          className={styles.wizard}
          layout="card"
          cardFit="viewport"
          stepHeading="sidebar"
          title={exam}
          description={details}
          current={currentStep}
          progressLabel={t("precheck.stepCount", { step: index + 1, total: steps.length })}
          steps={steps.map((key, position) => ({
            key, label: key === "rules" && !hasRules ? t("precheck.proctoring") : t(`precheck.steps.${key}`),
            result: position < index ? { state: "complete", label: labelsByStatus.pass } : undefined,
          }))}
          footer={
            <div className={styles.signature}>
              <EntryAttribution />
            </div>
          }
          actions={
            <>
              {currentStep !== "identity" && (
                <Button
                  size="lg" kind="ghost" icon={compact ? undefined : <ChevronLeft />}
                  disabled={envTestRunning}
                  onClick={() => setCurrentStep(steps[index - 1])}
                >
                  {t("common:button.previous")}
                </Button>
              )}
              {currentStep === "identity" && (
                <Button
                  size="lg" kind="primary" icon={compact ? undefined : <ArrowRight />} iconPosition="after"
                  data-testid="precheck-identity-next-btn"
                  disabled={!needsAttendance && (!eligible || (!resuming && !captureAgreed))}
                  onClick={eligible ? () => setCurrentStep("rules") : handleBackToDashboard}
                >
                  {needsAttendance
                    ? t(canScan ? "studentDashboard.attendance.checkIn" : "precheck.overviewLink")
                    : t("precheck.confirmIdentity")}
                </Button>
              )}
              {currentStep === "rules" && (
                <Button
                  size="lg" kind="primary" icon={compact ? undefined : <ArrowRight />} iconPosition="after"
                  data-testid="precheck-rules-next-btn"
                  disabled={!eligible || !consentComplete}
                  onClick={() => {
                    void refreshAnticheatConfig();
                    setCurrentStep("environment");
                  }}
                >
                  {t("precheck.steps.environment")}
                </Button>
              )}
              {currentStep === "environment" &&
                monitoringPlan.allowed &&
                (envAllPass ? (
                  <Button
                    size="lg" kind="primary"
                    icon={compact ? undefined : <ArrowRight />} iconPosition="after"
                    data-testid="precheck-environment-next-btn"
                    disabled={envTestRunning}
                    onClick={() => setCurrentStep("confirm")}
                  >
                    {t("precheck.steps.confirm")}
                  </Button>
                ) : (
                  <Button
                    size="lg" kind="primary"
                    icon={compact ? undefined : <PrecheckActionIcon id={activeId} />} iconPosition="after"
                    data-testid="precheck-environment-primary-btn"
                    onClick={() => { setStartGuardError(null); void runEnvironmentChecks(); }}
                    disabled={envTestRunning}
                  >
                    {envTestRunning
                      ? t("precheck.environment.status.checking")
                      : t(`precheck.actions.${nextCheck?.id}`)}
                  </Button>
                ))}
              {currentStep === "confirm" && (
                <Button
                  size="lg" kind="primary" icon={compact ? undefined : <ArrowRight />} iconPosition="after"
                  data-testid="precheck-confirm-start-btn"
                  disabled={loading || !eligible || !envAllPass || !monitoringPlan.allowed || !consentComplete}
                  onClick={() => { setStartGuardError(null); setPreparing(true); }}
                >
                  {t(continuing ? "precheck.resume" : "precheck.startExam")}
                </Button>
              )}
            </>
          }
        >
          {notices}

          {currentStep === "identity" && (
            <div className={styles.stepContent} key="identity">
              {identity}
              <section className={styles.disclosure}>
                <h3>{t("precheck.sharingTitle")}</h3>
                <p>{t("precheck.sharingNotice", { sources: entrySourceLabel })}</p>
              </section>
              {eligible && !resuming && (
                <Choice flush className={styles.consent}
                  type="checkbox"
                  data-testid="precheck-monitoring-consent"
                  checked={captureAgreed}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setAcceptedCapture(checked ? captureKey : null);
                    if (!checked) {
                      resetEnvironment();
                      setStartGuardError(null);
                    }
                  }}
                >
                  {t("precheck.sharingConsent")}
                </Choice>
              )}
              {!eligible && <PrecheckChecklist items={groupEligibilityChecks(checks, t)} />}
            </div>
          )}

          {currentStep === "rules" && (
            <div className={styles.stepContent} key="rules">
              <section>
                {hasRules && <h3>{t("precheck.proctoring")}</h3>}
                <ul className={styles.instructions}>
                  <li><Laptop size={20} aria-hidden="true" />{t("precheck.monitoringRule")}</li>
                  {monitoringPlan.sources.webcam.enabled && (
                    <li><Video size={20} aria-hidden="true" />{t("precheck.cameraRule")}</li>
                  )}
                  <li><Screen size={20} aria-hidden="true" />{t("precheck.interruptionRule")}</li>
                </ul>
              </section>
              {hasRules && contest?.rules && (
                <section>
                  <h3>{t("precheck.contestRules")}</h3>
                  <OriginalButton language={instructionLanguage} />
                  <MarkdownRenderer enableMath>{instructionLanguage.fields?.rules ?? contest.rules}</MarkdownRenderer>
                </section>
              )}
              {eligible && !resuming && (
                <Choice flush className={styles.consent}
                  type="checkbox"
                  data-testid="precheck-rules-consent"
                  checked={agreed}
                  onChange={(event) => setAcceptedRules(event.currentTarget.checked ? rulesKey : null)}
                >
                  {t(hasRules ? "precheck.rulesConsent" : "precheck.proctoringConsent")}
                </Choice>
              )}
            </div>
          )}

          {currentStep === "environment" && !monitoringPlan.allowed && (
            <div className={styles.stepContent} key="step-1-unsupported">
              <h2>
                <WarningAltFilled
                  size={20}
                  style={{ color: "var(--pt-danger)" }}
                />
                {t(
                  "precheck.environment.deviceUnsupported.title",
                  "不支援此裝置",
                )}
              </h2>
              <p
                style={{
                  color: "var(--pt-text-secondary)",
                  marginBottom: "var(--pt-space-4)",
                  lineHeight: 1.6,
                }}
              >
                {monitoringPlan.missingEnabledSources.includes("screen_share")
                  ? t(
                      "precheck.environment.deviceUnsupported.screenShareRequired",
                      "嚴格考試模式需使用電腦瀏覽器（必須能分享螢幕）。請改用電腦重新進入。",
                    )
                  : t(
                      "precheck.environment.deviceUnsupported.missingCapabilities",
                      "本考試需要 {{sources}}，但此裝置或瀏覽器不支援。請換用支援的裝置或瀏覽器後重試。",
                      {
                        sources: t(
                          "precheck.entryDevice.source.webcam",
                          "Webcam",
                        ),
                      },
                    )}
              </p>
            </div>
          )}

          {currentStep === "environment" && monitoringPlan.allowed && (
            <div className={styles.stepContent} key="environment" role="region"
              aria-label={t("precheck.steps.environment")} tabIndex={0}>
              <PrecheckChecklist items={groupEnvironmentChecks(envChecks, t)} activeId={activeId} activeRow={activeRow} />
            </div>
          )}

          {currentStep === "confirm" && (
            <div className={styles.stepContent} key="confirm">
              <dl className={styles.summary}>
                {user?.email && <div><dt>{t("common:preferences.email")}</dt><dd>{user.email}</dd></div>}
                {displayName && (
                  <div>
                    <dt>{t("precheck.candidate")}</dt>
                    <dd>{displayName}{user && displayName !== user.username && ` @${user.username}`}</dd>
                  </div>
                )}
                <div><dt>{t("examWorkspace.publish.name")}</dt><dd>{exam}</dd></div>
                {answerTime && <div><dt>{t("dashboard.answerTime")}</dt><dd>{answerTime}</dd></div>}
                {questionCount != null && questionCount > 0 && (
                  <div><dt>{t("examWorkspace.publish.questions")}</dt><dd>{t("examEditor.questionCount", { count: questionCount })}</dd></div>
                )}
              </dl>
              {(sharingPassed || cameraPassed) && (
                <section className={styles.feeds} aria-label={t("precheck.liveSources")}>
                  {sharingPassed && (
                    <figure>
                      <figcaption><Screen size={20} aria-hidden="true" />{t("precheck.screenSource")}</figcaption>
                      <CapturePreview source="screen" label={t("precheck.screenSource")} />
                    </figure>
                  )}
                  {cameraPassed && (
                    <figure>
                      <figcaption><Video size={20} aria-hidden="true" />{t("precheck.cameraSource")}</figcaption>
                      <CapturePreview source="webcam" label={t("precheck.cameraSource")} />
                    </figure>
                  )}
                </section>
              )}
            </div>
          )}
        </WizardLayout>
      </div>
    </ExamEntry>
  );
};

export default ExamPrecheckScreen;
