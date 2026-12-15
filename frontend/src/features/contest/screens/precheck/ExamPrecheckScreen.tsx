import { candidateEnd } from "../../domain/individualTiming";
import i18n from "i18next";
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@carbon/react";
import { Notice } from "@/shared/ui/kit";
import {
  Screen,
  Time,
  Video,
  Save,
  ArrowLeft,
  Checkmark,
  ApplicationWeb,
  Keyboard,
  FitToScreen,
  ArrowRight,
  WarningAlt,
} from "@carbon/icons-react";
import {
  isExamFullscreen,
  observeExamDisplayMode,
} from "../../anticheat/fullscreenAdapter";
import { useExamSessionFlow } from "@/features/contest/hooks/useExamSessionFlow";
import {
  markExamPrecheckPassed,
  hasExamPrecheckPassed,
  syncExamPrecheckGateByStatus,
} from "@/features/contest/anticheat/examPrecheckGate";
import {
  clearPrecheckScreenShareHandoff,
  setPrecheckScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import {
  clearPrecheckWebcamHandoff,
  setPrecheckWebcamHandoff,
} from "@/features/contest/anticheat/webcamHandoffStore";
import {
  getClassroomContestAdminPath,
  getClassroomContestDashboardPath,
  getExamPreviewSolvePath,
} from "@/features/contest/domain/contestRoutePolicy";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import { setAnticheatPhase } from "@/features/contest/anticheat/orchestrator";
import {
  applyPreflightFailureToEnvChecks,
  type CheckItem,
  createEligibilityChecks,
  createEnvironmentChecks,
  groupEligibilityChecks,
  groupEnvChecks,
  type EnvironmentCheckFilter,
  createStatusMeta,
  runEnvChecks,
  runStartPreflightValidation,
} from "./precheckEnvironment";
import { useContestAnticheatConfig } from "@/features/contest/hooks/useContestAnticheatConfig";
import {
  buildExamEntryDeviceMetadata,
  detectAnticheatCapability,
  resolveDeviceMonitoringPlan,
} from "@/features/contest/domain/anticheatModulePolicy";
import {
  requestUserMediaVideo,
  supportsUserMediaApi,
} from "@/features/contest/anticheat/mediaApi";
import { isStreamHealthy } from "@/features/contest/anticheat/mediaStreamHealth";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { ExamStartSequence } from "./ExamStartSequence";
import { ExamPreferences, ExamStepTitle } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

const ATTENDANCE_READY_CHECK_IN_STATUSES = new Set(["photo_confirmed", "teacher_assisted"]);

interface ExamPrecheckScreenProps {
  preview?: boolean;
}

const ExamPrecheckScreen: React.FC<ExamPrecheckScreenProps> = ({ preview = false }) => {
  const { t } = useTranslation(["contest", "common"]);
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
  const entrySourceLabel = [
    t("precheck.entryDevice.source.screenShare", "螢幕畫面"),
    ...(monitoringPlan.sources.webcam.enabled ? [t("precheck.entryDevice.source.webcam", "Webcam")] : []),
  ].join(" + ");
  // The answering entry differs per contest type (coding needs a problemId,
  // paper exam does not). Ask the type module instead of hardcoding /solve.
  const getPostPrecheckRoute = useCallback(() => {
    if (!contestId || !effectiveClassroomId) return "";
    if (preview) {
      return getExamPreviewSolvePath(effectiveClassroomId, contestId);
    }
    return getContestTypeModule(contest?.contestType).student.getAnsweringEntryPath(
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

  const [currentStep, setCurrentStep] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const transition = useRef<ViewTransition | null>(null);
  const changeStep = (step: number) => {
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCurrentStep(step);
      return;
    }
    transition.current?.skipTransition();
    document.documentElement.classList.add(styles.transitioning);
    const next = document.startViewTransition(() => flushSync(() => setCurrentStep(step)));
    transition.current = next;
    void next.finished.catch(() => {}).finally(() => {
      if (transition.current === next) {
        transition.current = null;
        document.documentElement.classList.remove(styles.transitioning);
      }
    });
  };

  useLayoutEffect(() => {
    if (transition.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const animation = panel.current?.animate?.([
      { opacity: 0, transform: "perspective(1600px) rotateY(10deg) translateX(16px) scale(.98)" },
      { opacity: 1, transform: "perspective(1600px) rotateY(0) translateX(0) scale(1)" },
    ], { duration: 420, easing: "cubic-bezier(.2,0,.2,1)" });
    return () => animation?.cancel();
  }, [currentStep]);
  const [checks, setChecks] = useState<CheckItem[]>(() => createEligibilityChecks(t));
  const checkFilter: EnvironmentCheckFilter = {
    requireScreenShare: monitoringPlan.precheck.requireScreenShare,
    requireSingleMonitor: monitoringPlan.precheck.requireSingleMonitor,
    enableWebcam: monitoringPlan.precheck.enableWebcam,
  };
  const [envChecks, setEnvChecks] = useState<CheckItem[]>(() => createEnvironmentChecks(t, checkFilter));
  const [envTestRunning, setEnvTestRunning] = useState(false);

  useEffect(() => {
    const localized = createEnvironmentChecks(t, {
      requireScreenShare: checkFilter.requireScreenShare,
      requireSingleMonitor: checkFilter.requireSingleMonitor,
      enableWebcam: checkFilter.enableWebcam,
    });
    setEnvChecks(previous => {
      if (previous.length !== localized.length || previous.some((item, i) => item.id !== localized[i].id)) return localized;
      return previous.map((item, i) => ({ ...item, label: localized[i].label }));
    });
  }, [checkFilter.requireScreenShare, checkFilter.requireSingleMonitor, checkFilter.enableWebcam, t]);
  const [startedContestId, setStartedContestId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"ready" | "preparing" | "starting">("ready");
  const [startGuardError, setStartGuardError] = useState<string | null>(null);
  // The start effect depends on values that change identity every render, so
  // without this a re-render during the request would start the exam again.
  const startingRef = useRef(false);
  const lastInteractionAtRef = useRef<number>(0);
  const statusMeta = createStatusMeta(t);

  const requestMonitorScreenShare = useCallback(async (): Promise<{
    granted: boolean;
    displaySurface: string | null;
    detail: string;
  }> => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return {
        granted: false,
        displaySurface: null,
        detail: t("precheck.environment.errors.browserNotSupported"),
      };
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      const settings = (track?.getSettings?.() || {}) as MediaTrackSettings & {
        displaySurface?: string;
      };
      const displaySurface = settings.displaySurface;

      setPrecheckScreenShareHandoff(stream);

      return {
        granted: true,
        displaySurface: displaySurface ?? null,
        detail:
          displaySurface === "monitor"
            ? t("precheck.environment.checks.sharing")
            : t("precheck.environment.errors.notMonitor"),
      };
    } catch {
      clearPrecheckScreenShareHandoff(true);
      return {
        granted: false,
        displaySurface: null,
        detail: t("precheck.environment.errors.sharingFailed"),
      };
    }
  }, [t]);

  const requestWebcamCapture = useCallback(async (): Promise<{
    granted: boolean;
    detail: string;
  }> => {
    if (!supportsUserMediaApi()) {
      return {
        granted: false,
        detail: t("precheck.environment.errors.webcamUnsupported", "此瀏覽器不支援 Webcam。"),
      };
    }
    try {
      const stream = await requestUserMediaVideo();
      if (!isStreamHealthy(stream)) {
        stream.getTracks().forEach((t) => t.stop());
        clearPrecheckWebcamHandoff(true);
        return {
          granted: false,
          detail: t("precheck.environment.errors.webcamFailed", "Webcam 無法使用，請重新授權。"),
        };
      }
      setPrecheckWebcamHandoff(stream);
      return {
        granted: true,
        detail: t("precheck.environment.checks.webcam", "Webcam"),
      };
    } catch {
      clearPrecheckWebcamHandoff(true);
      return {
        granted: false,
        detail: t("precheck.environment.errors.webcamFailed", "Webcam 無法使用，請重新授權。"),
      };
    }
  }, [t]);

  // Initialize precheck phase and clear stale handoffs once per route entry.
  useEffect(() => {
    if (!contestId) return;
    if (!preview) {
      setAnticheatPhase(contestId, "PRECHECK");
    }
    clearPrecheckScreenShareHandoff(true);
    clearPrecheckWebcamHandoff(true);
    return () => {
      if (preview) {
        clearPrecheckScreenShareHandoff(true);
        clearPrecheckWebcamHandoff(true);
      }
    };
  }, [contestId, preview]);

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
  // Step 1: Participation & submission verification
  useEffect(() => {
    if (!contest) return;
    const attendanceRequired = preview
      ? !!(contest.attendanceCheckEnabled || contest.attendanceStatus?.attendanceRequired)
      : !!contest.attendanceStatus?.attendanceRequired;
    const attendanceReady =
      preview ||
      ATTENDANCE_READY_CHECK_IN_STATUSES.has(
        contest.attendanceStatus?.checkInStatus ?? "",
      );

    const eligibility = createEligibilityChecks(t, { requireAttendance: attendanceRequired }).map<CheckItem>((item) => {
      if (item.id === "participation") {
        return preview || contest.examStatus
          ? { ...item, status: "pass", detail: t("precheck.eligibility.status.passed") }
          : { ...item, status: "fail", detail: t("precheck.eligibility.status.failed") };
      }
      if (item.id === "submitted") {
        if (!preview && contest.examStatus === "submitted") {
          return contest.allowMultipleJoins
            ? { ...item, status: "pass", detail: t("precheck.eligibility.status.submittedAllowed") }
            : { ...item, status: "fail", detail: t("precheck.eligibility.status.submittedDenied") };
        }
        return { ...item, status: "pass", detail: t("precheck.eligibility.status.noSubmission") };
      }
      if (item.id === "attendance") {
        return attendanceReady
          ? {
              ...item,
              status: "pass",
              detail: t("precheck.eligibility.status.attendancePassed", "已完成考試簽到。"),
            }
          : {
              ...item,
              status: "fail",
              detail: t("precheck.eligibility.status.attendanceRequired", "請先在競賽主頁完成簽到。"),
            };
      }
      return item;
    });
    setChecks(eligibility);
    if (entryInitialized.current !== contest.id) {
      entryInitialized.current = contest.id;
      if (!preview) {
        const resume = contest.examStatus === "in_progress" || contest.examStatus === "paused";
        if (resume && eligibility.every(item => item.status === "pass")) setCurrentStep(1);
      }
    }
  }, [contest, preview, t]);

  const needsAttendance = checks.some(item => item.id === "attendance" && item.status === "fail");
  useEffect(() => {
    if (!needsAttendance || preview) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshContest();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [needsAttendance, preview, refreshContest]);
  const step1AllPass = checks.every((c) => c.status === "pass");

  useEffect(() => {
    lastInteractionAtRef.current = Date.now();
    const markInteracted = () => {
      lastInteractionAtRef.current = Date.now();
    };
    document.addEventListener("pointerdown", markInteracted, true);
    document.addEventListener("keydown", markInteracted, true);
    return () => {
      document.removeEventListener("pointerdown", markInteracted, true);
      document.removeEventListener("keydown", markInteracted, true);
    };
  }, []);

  const nextCheck = envChecks.find(item => item.status !== "pass");
  const runEnvironmentChecks = async () => {
    if (!nextCheck || envTestRunning) return;
    await runEnvChecks({
      t,
      envTestRunning,
      requireScreenShare: monitoringPlan.precheck.requireScreenShare,
      requireSingleMonitor: monitoringPlan.precheck.requireSingleMonitor,
      requireWebcam: monitoringPlan.precheck.requireWebcam,
      enableWebcam: monitoringPlan.precheck.enableWebcam,
      checkId: nextCheck.id,
      requestMonitorScreenShare,
      requestWebcamCapture,
      lastInteractionAt: lastInteractionAtRef.current,
      setStartGuardError,
      setEnvChecks,
      setEnvTestRunning,
    });
  };

  const envAllPass = envChecks.every((c) => c.status === "pass");

  const fullscreenPassed = envChecks.some((item) => item.id === "fullscreen" && item.status === "pass");
  useEffect(() => {
    if (!fullscreenPassed || phase !== "ready") return;
    const verify = () => {
      if (isExamFullscreen()) return;
      const detail = t("precheck.environment.errors.fullscreenFailed");
      applyPreflightFailureToEnvChecks({ checkId: "fullscreen", detail }, setEnvChecks, setEnvTestRunning, t);
      setCurrentStep(1);
    };
    document.addEventListener("fullscreenchange", verify);
    const unsubscribe = observeExamDisplayMode(verify);
    verify();
    return () => {
      document.removeEventListener("fullscreenchange", verify);
      unsubscribe();
    };
  }, [fullscreenPassed, phase, t]);

  const attendanceStatus = contest?.attendanceStatus;
  const handleStart = useCallback(async () => {
    setStartGuardError(null);
    if (
      !preview &&
      attendanceStatus?.attendanceRequired &&
      !ATTENDANCE_READY_CHECK_IN_STATUSES.has(attendanceStatus.checkInStatus)
    ) {
      setStartGuardError(t("precheck.eligibility.status.attendanceRequired", "請先在競賽主頁完成簽到。"));
      setCurrentStep(0);
      return;
    }
    if (!monitoringPlan.allowed) {
      const firstMissing = monitoringPlan.missingEnabledSources[0];
      const detail =
        firstMissing === "screen_share"
          ? t("precheck.environment.errors.browserNotSupported")
          : t("precheck.environment.errors.webcamUnsupported", "此瀏覽器不支援 Webcam。");
      setStartGuardError(detail);
      setCurrentStep(1);
      return;
    }
    const { failure: validationFailure } = await runStartPreflightValidation(t, {
      requireScreenShare: monitoringPlan.precheck.requireScreenShare,
      requireSingleMonitor: monitoringPlan.precheck.requireSingleMonitor,
      requireWebcam: monitoringPlan.precheck.requireWebcam,
      enableWebcam: monitoringPlan.precheck.enableWebcam,
    });
    if (validationFailure) {
      applyPreflightFailureToEnvChecks(
        validationFailure,
        setEnvChecks,
        setEnvTestRunning,
        t
      );
      setStartGuardError(validationFailure.detail);
      setCurrentStep(1);
      return;
    }
    setPhase("preparing");
  }, [
    preview,
    attendanceStatus,
    monitoringPlan.allowed,
    monitoringPlan.missingEnabledSources,
    monitoringPlan.precheck.requireScreenShare,
    monitoringPlan.precheck.requireSingleMonitor,
    monitoringPlan.precheck.requireWebcam,
    monitoringPlan.precheck.enableWebcam,
    t,
  ]);

  useEffect(() => {
    if (phase !== "starting") {
      startingRef.current = false;
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    (async () => {
      const { failure: validationFailure, observation } =
        await runStartPreflightValidation(t, {
          requireScreenShare: monitoringPlan.precheck.requireScreenShare,
          requireSingleMonitor: monitoringPlan.precheck.requireSingleMonitor,
          requireWebcam: monitoringPlan.precheck.requireWebcam,
          enableWebcam: monitoringPlan.precheck.enableWebcam,
        });
      if (validationFailure) {
        applyPreflightFailureToEnvChecks(
          validationFailure,
          setEnvChecks,
          setEnvTestRunning,
          t
        );
        setStartGuardError(validationFailure.detail);
        setCurrentStep(1);
        setPhase("ready");
        return;
      }
      // Hand the observation to the server so a passed pre-check leaves an
      // auditable record instead of only a sessionStorage flag.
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
          precheck_client_occurred_at_ms: Date.now(),
        });
      if (!started || !contestId) { setPhase("ready"); return; }
      if (!preview) {
        setStartedContestId(contestId);
      }
      if (!isExamFullscreen()) {
        const detail = t("precheck.environment.errors.fullscreenFailed");
        applyPreflightFailureToEnvChecks({ checkId: "fullscreen", detail }, setEnvChecks, setEnvTestRunning, t);
        setStartGuardError(detail);
        setCurrentStep(1);
        setPhase("ready");
        return;
      }
      if (preview) {
        clearPrecheckScreenShareHandoff(true);
        clearPrecheckWebcamHandoff(true);
        navigate(getPostPrecheckRoute(), { replace: true });
        return;
      }
      markExamPrecheckPassed(contestId);
      navigate(getPostPrecheckRoute());
    })();
  }, [
    preview,
    phase,
    startedContestId,
    contestId,
    monitoringPlan.precheck.enableWebcam,
    monitoringPlan.precheck.requireScreenShare,
    monitoringPlan.precheck.requireSingleMonitor,
    monitoringPlan.precheck.requireWebcam,
    getPostPrecheckRoute,
    navigate,
    startSession,
    t,
    anticheatConfig?.integrityRun?.registrySnapshot?.version,
    entryDeviceMetadata,
    envChecks,
  ]);

  const checkIcons: Record<string, typeof Screen> = { device: ApplicationWeb, screen: Screen, webcam: Video, fullscreen: FitToScreen, interaction: Keyboard };
  const requirementKeys: Record<string, string> = { device: "browser", screen: "screen", webcam: "webcam" };
  const renderCheckList = (items: CheckItem[]) => (
    <div className={styles.checkList}>
      {items.map((item) => {
        const Icon = checkIcons[item.id] ?? statusMeta[item.status].Icon;
        const hint = requirementKeys[item.id];
        return (
          <div key={item.id} className={styles.checkItem} data-status={item.status}>
            <Icon size={20} aria-hidden="true" />
            <div style={{ flex: 1 }}>
              <div className={styles.checkLabelRow}>
                <div className={styles.checkLabel}>{item.label}</div>
                <div className={styles.checkStatusText} data-status={item.status}>
                  {statusMeta[item.status].label}
                </div>
              </div>
              {item.detail ? <div className={styles.checkDetail}>{item.detail}</div> :
                hint && item.status !== "pass" && <div className={styles.checkDetail}>{t(`precheck.environment.requirements.${hint}`)}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );

  if (phase !== "ready") {
    return <ExamStartSequence title={contest?.name ?? ""} coding={contest?.contestType === "coding"}
      minutes={!contest?.startedAt && !contest?.deadlineAt ? contest?.individualDurationMinutes : undefined}
      starting={phase === "starting"} onStart={() => setPhase("starting")} />;
  }

  const stepLabel = t(
    [
      "precheck.overview",
      "precheck.steps.environment",
      "precheck.steps.confirmation",
    ][currentStep],
  );
  const deadline = contest?.endTime
    ? new Date(candidateEnd(contest)).toLocaleString(i18n.language || undefined, {
        dateStyle: "short",
        timeStyle: "short",
      })
    : null;

  const submitRule = contest?.individualDurationMinutes && !contest.startedAt && !contest.deadlineAt
    ? t("individual.submitRule", "開始作答後計時 {{minutes}} 分鐘，時間到自動交卷。", { minutes: contest.individualDurationMinutes })
    : deadline
      ? t("precheck.instruction.autoSubmitAt", { time: deadline })
      : t("precheck.instruction.autoSubmit");

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <aside className={styles.summary}>
          <ExamStepTitle title={stepLabel} />
          <div className={styles.summaryBottom}>
            <div className={styles.examCard}>
              <strong>{contest?.name || t("precheck.title")}</strong>
              {deadline && (
                <span>
                  <Time size={16} />
                  {contest?.individualDurationMinutes && !contest.deadlineAt && !contest.startedAt
                    ? t("individual.precheck", "最晚開始 {{time}} · 限時 {{minutes}} 分鐘", { time: deadline, minutes: contest.individualDurationMinutes })
                    : t("precheck.deadline", { time: deadline })}
                </span>
              )}
            </div>
            <BrandLockup size={16} />
          </div>
        </aside>
        <section ref={panel} className={styles.panel}>
          <header className={styles.toolbar}>
            <ExamPreferences />
          </header>
          <div className={styles.body} key={currentStep}>
            {error && (
              <Notice
                tone="danger"
                title={t("common:error.title")}
                description={error}
                style={{ marginBottom: "1rem" }}
              />
            )}
            {startGuardError && (
              <Notice
                tone="danger"
                title={t("common:error.validationFailed")}
                description={startGuardError}
                style={{ marginBottom: "1rem" }}
              />
            )}

            {currentStep === 0 && (
              <div className={styles.stepContent} key="step-0">
                <h2>{t("precheck.instruction.title")}</h2>
                <ul className={styles.rules}>
                  {[
                    {
                      icon: Screen,
                      title: t("precheck.ruleScreen"),
                      text: t("precheck.instruction.keepFullscreen"),
                    },
                    {
                      icon: Video,
                      title: t("precheck.entryDevice.monitoring"),
                      text: t("precheck.instruction.recorded", {
                        sources: entrySourceLabel,
                      }),
                    },
                    {
                      icon: Save,
                      title: t("precheck.ruleSubmit"),
                      text: submitRule,
                    },
                  ].map(({ icon: Icon, title, text }) => (
                    <li key={title}>
                      <Icon size={20} />
                      <div>
                        <h3>{title}</h3>
                        <p dangerouslySetInnerHTML={{ __html: text }} />
                      </div>
                    </li>
                  ))}
                </ul>
                {!step1AllPass &&
                  renderCheckList(groupEligibilityChecks(checks, t))}
              </div>
            )}

            {currentStep === 1 && !monitoringPlan.allowed && (
              <div className={styles.stepContent} key="step-1-unsupported">
                <h2>
                  <WarningAlt
                    size={20}
                    style={{ color: "var(--cds-support-error)" }}
                  />
                  {t(
                    "precheck.environment.deviceUnsupported.title",
                    "不支援此裝置",
                  )}
                </h2>
                <p
                  style={{
                    color: "var(--cds-text-secondary)",
                    marginBottom: "1rem",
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

            {currentStep === 1 && monitoringPlan.allowed && (
              <div className={styles.stepContent} key="step-1">
                <h2>{t("precheck.permissions")}</h2>
                {renderCheckList(groupEnvChecks(envChecks, t))}
              </div>
            )}

            {currentStep === 2 && (
              <div className={styles.stepContent} key="step-2">
                <h2>{t("precheck.ready")}</h2>
                <ul className={styles.readyList}>
                  {groupEnvChecks(envChecks, t).map(item => (
                    <li key={item.id}><Checkmark size={20} />{item.label}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <footer className={styles.footer}>
            <div className={styles.progress} role="status">
              <span className={styles.ring} aria-hidden="true">
                <svg viewBox="0 0 40 40" focusable="false">
                  <circle cx="20" cy="20" r="18" />
                  <circle cx="20" cy="20" r="18" pathLength="100" strokeDasharray="100"
                    strokeDashoffset={100 - (currentStep + 1) / 3 * 100} />
                </svg>
                {currentStep + 1}
              </span>
              <div>
                <small>
                  {t("precheck.stepCount", { step: currentStep + 1 })}
                </small>
                <strong>{stepLabel}</strong>
              </div>
            </div>
            <div className={styles.actions}>
              {currentStep > 0 && (
                <Button
                  kind="secondary"
                  renderIcon={ArrowLeft}
                  data-testid={
                    currentStep === 2
                      ? "precheck-step3-prev-btn"
                      : "precheck-step2-prev-btn"
                  }
                  disabled={envTestRunning}
                  onClick={() => changeStep(currentStep - 1)}
                >
                  {t("common:button.previous")}
                </Button>
              )}
              {currentStep === 0 && (
                <Button
                  kind="primary"
                  renderIcon={ArrowRight}
                  data-testid="precheck-step1-next-btn"
                  disabled={!step1AllPass && !needsAttendance}
                  onClick={
                    step1AllPass
                      ? () => {
                          void refreshAnticheatConfig();
                          changeStep(1);
                        }
                      : handleBackToDashboard
                  }
                >
                  {needsAttendance
                    ? t(canScan ? "studentDashboard.attendance.checkIn" : "precheck.overviewLink")
                    : t("precheck.eligibility.nextStep")}
                </Button>
              )}
              {currentStep === 1 &&
                monitoringPlan.allowed &&
                (envAllPass ? (
                  <Button
                    kind="primary"
                    renderIcon={ArrowRight}
                    data-testid="precheck-step2-next-btn"
                    onClick={() => changeStep(2)}
                  >
                    {t("precheck.environment.status.next")}
                  </Button>
                ) : (
                  <Button
                    kind="primary"
                    renderIcon={FitToScreen}
                    data-testid="precheck-step2-primary-btn"
                    onClick={runEnvironmentChecks}
                    disabled={envTestRunning}
                  >
                    {envTestRunning
                      ? t("precheck.environment.status.checking")
                      : t(`precheck.actions.${nextCheck?.id}`)}
                  </Button>
                ))}
              {currentStep === 2 && (
                <Button
                  kind="primary"
                  data-testid="precheck-confirm-start-btn"
                  disabled={loading}
                  onClick={handleStart}
                >
                  {!preview && (
                    contest?.examStatus === "in_progress" ||
                    contest?.examStatus === "paused" ||
                    startedContestId === contestId
                  )
                    ? t("precheck.resume")
                    : t("precheck.begin")}
                </Button>
              )}
            </div>
          </footer>
        </section>
      </div>
    </main>
  );
};

export default ExamPrecheckScreen;
