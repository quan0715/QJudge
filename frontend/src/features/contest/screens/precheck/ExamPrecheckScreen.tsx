import { Time, FitToScreen, Laptop, Screen, Video, User, WarningAltFilled, Avatar, ChevronLeft, ArrowRight, Button, Choice, MediaPreview, CheckItem as CheckRow, WizardLayout } from "@popcornt/ui";
import { useAuth } from "@/features/auth/contexts/AuthContext";
import { formatEntryTime } from "../../domain/examOverview";
import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import { Notice } from "@/shared/ui/kit";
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
  peekPrecheckScreenShareHandoff,
} from "@/features/contest/anticheat/screenShareHandoffStore";
import {
  clearPrecheckWebcamHandoff,
  setPrecheckWebcamHandoff,
  peekPrecheckWebcamHandoff,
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
  groupEnvironmentChecks,
  environmentRowId,
  interactionError,
  type EnvironmentCheckFilter,
  checkLabels,
  runEnvChecks,
  inspectDisplays,
  updateCheck,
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
import { isStreamHealthy, isStreamLive } from "@/features/contest/anticheat/mediaStreamHealth";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { checkGraphicsEnvironment } from "@/features/contest/detectors/graphicsEnvironmentCheck";
import { ExamStartSequence } from "./ExamStartSequence";
import { EntryAttribution, ExamEntry, EntryPreferences } from "./ExamEntryPresentation";
import styles from "./ExamPrecheck.module.scss";

const ATTENDANCE_READY_CHECK_IN_STATUSES = new Set(["photo_confirmed", "teacher_assisted"]);

interface ExamPrecheckScreenProps {
  preview?: boolean;
}

// The handoff owns the tracks. A preview must never consume or stop them.
function CapturePreview({ source, label }: { source: "screen" | "webcam"; label: string }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const capture = source === "screen" ? peekPrecheckScreenShareHandoff() : peekPrecheckWebcamHandoff();
    if (!capture || !isStreamLive(capture)) return;
    const track = capture.getVideoTracks()[0];
    const ended = () => setStream(null);
    setStream(capture);
    track.addEventListener("ended", ended);
    return () => track.removeEventListener("ended", ended);
  }, [source]);

  useEffect(() => {
    const player = video.current;
    if (!player || !stream) return;
    player.srcObject = stream;
    return () => { player.srcObject = null; };
  }, [stream]);

  return stream ? (
    <MediaPreview state="ready" className={styles.preview}>
      <video ref={video} aria-label={label} autoPlay muted playsInline />
    </MediaPreview>
  ) : null;
}

const checkIcons: Record<string, typeof Laptop> = {
  device: Laptop, shareScreen: Screen,
  webcam: Video, fullscreen: FitToScreen, eligibility: User,
};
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

  const [acceptedCapture, setAcceptedCapture] = useState<string | null>(null);
  const [acceptedRules, setAcceptedRules] = useState<string | null>(null);
  const captureKey = JSON.stringify([contestId, user?.username, monitoringPlan.sources.screenShare.enabled, monitoringPlan.sources.webcam.enabled]);
  const hasRules = Boolean(contest?.rules?.trim());
  const rulesKey = JSON.stringify([captureKey, contest?.rules]);
  const captureAgreed = acceptedCapture === captureKey;
  const resuming = !preview && (contest?.examStatus === "in_progress" || contest?.examStatus === "paused");
  const agreed = acceptedRules === rulesKey;
  const consentComplete = resuming || (captureAgreed && agreed);
  const [currentStep, setCurrentStep] = useState<PreparationStep>("identity");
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
  const labelsByStatus = checkLabels(t);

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

  // A change of candidate or required sources invalidates the previous grant.
  useEffect(() => {
    if (acceptedCapture === null || captureAgreed) return;
    setAcceptedCapture(null);
    setAcceptedRules(null);
    clearPrecheckScreenShareHandoff(true);
    clearPrecheckWebcamHandoff(true);
    setEnvChecks(createEnvironmentChecks(t, {
      requireScreenShare: checkFilter.requireScreenShare,
      requireSingleMonitor: checkFilter.requireSingleMonitor,
      enableWebcam: checkFilter.enableWebcam,
    }));
    setStartGuardError(null);
  }, [acceptedCapture, captureAgreed, checkFilter.requireScreenShare, checkFilter.requireSingleMonitor, checkFilter.enableWebcam, t]);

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
        if (resume && eligibility.every(item => item.status === "pass")) setCurrentStep("environment");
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
  const eligible = checks.every((c) => c.status === "pass");

  useEffect(() => {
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
  useEffect(() => {
    if (currentStep !== "environment" || !monitoringPlan.allowed || envTestRunning || !nextCheck) return;
    if (nextCheck.id === "interaction" && (nextCheck.status === "pending" || nextCheck.status === "blocked")) {
      const error = interactionError(t, lastInteractionAtRef.current);
      updateCheck(setEnvChecks, "interaction", error ? "fail" : "pass", error);
      return;
    }
    if (nextCheck.status !== "pending") return;
    if (nextCheck.id === "graphics") {
      const { failure } = checkGraphicsEnvironment();
      updateCheck(setEnvChecks, "graphics", failure ? "fail" : "pass",
        failure ? t(`precheck.environment.errors.${failure}`) : undefined);
    } else if (nextCheck.id === "singleMonitor") {
      let cancelled = false;
      void inspectDisplays(t).then(result => {
        if (!cancelled && result) updateCheck(setEnvChecks, "singleMonitor", result.status, result.detail);
      });
      return () => { cancelled = true; };
    }
  }, [currentStep, monitoringPlan.allowed, envTestRunning, nextCheck?.id, nextCheck?.status, t]);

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

  // Keep the next action visible inside the checklist as previews expand.
  const activeRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (currentStep !== "environment" || envTestRunning) return;
    // The preview attaches its stream after mount. Measure once it occupies space.
    const frame = requestAnimationFrame(() => {
      activeRow.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [currentStep, envTestRunning, nextCheck?.id, nextCheck?.status, phase]);

  // Watch both captures even if the student returns to an earlier step.
  const sharingPassed = envChecks.some(item => item.id === "shareScreen" && item.status === "pass");
  const cameraPassed = envChecks.some(item => item.id === "webcam" && item.status === "pass");
  useEffect(() => {
    if (phase !== "ready") return;
    const watch = (id: "shareScreen" | "webcam", stream: MediaStream | null) => {
      const lost = () => {
        const screen = id === "shareScreen";
        const detail = screen
          ? t("precheck.environment.errors.sharingInterrupted")
          : t("precheck.environment.errors.webcamFailed");
        if (screen) clearPrecheckScreenShareHandoff(true);
        else clearPrecheckWebcamHandoff(true);
        setEnvChecks(items => items.map(item =>
          item.id === id ? { ...item, status: "fail", detail } : item
        ));
      };
      if (!stream) {
        lost();
        return;
      }
      const track = stream.getVideoTracks()[0];
      // Calling track.stop() (including handoff expiry) need not fire ended.
      const verify = () => {
        if (!(id === "webcam" ? isStreamHealthy(stream) : isStreamLive(stream))) lost();
      };
      track?.addEventListener("ended", lost);
      const timer = window.setInterval(verify, 1000);
      verify();
      return () => {
        track?.removeEventListener("ended", lost);
        window.clearInterval(timer);
      };
    };
    const unwatchScreen = sharingPassed && watch("shareScreen", peekPrecheckScreenShareHandoff());
    const unwatchCamera = cameraPassed && watch("webcam", peekPrecheckWebcamHandoff());
    return () => {
      if (unwatchScreen) unwatchScreen();
      if (unwatchCamera) unwatchCamera();
    };
  }, [sharingPassed, cameraPassed, phase, t]);

  const fullscreenPassed = envChecks.some((item) => item.id === "fullscreen" && item.status === "pass");
  useEffect(() => {
    if (!fullscreenPassed || phase !== "ready") return;
    const verify = () => {
      if (isExamFullscreen()) return;
      const detail = t("precheck.environment.errors.fullscreenFailed");
      applyPreflightFailureToEnvChecks({ checkId: "fullscreen", detail }, setEnvChecks, setEnvTestRunning, t);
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
  const handleStart = () => {
    setStartGuardError(null);
    if (
      !preview &&
      attendanceStatus?.attendanceRequired &&
      !ATTENDANCE_READY_CHECK_IN_STATUSES.has(attendanceStatus.checkInStatus)
    ) {
      setStartGuardError(t("precheck.eligibility.status.attendanceRequired", "請先在競賽主頁完成簽到。"));
      setCurrentStep("identity");
      return;
    }
    if (!monitoringPlan.allowed) {
      const firstMissing = monitoringPlan.missingEnabledSources[0];
      const detail =
        firstMissing === "screen_share"
          ? t("precheck.environment.errors.browserNotSupported")
          : t("precheck.environment.errors.webcamUnsupported", "此瀏覽器不支援 Webcam。");
      setStartGuardError(detail);
      setCurrentStep("environment");
      return;
    }
    setPhase("preparing");
  };

  useEffect(() => {
    if (phase === "starting" && (!eligible || !consentComplete)) {
      setCurrentStep(eligible && captureAgreed ? "rules" : "identity");
      setPhase("ready");
      return;
    }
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
        setCurrentStep("environment");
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
        setCurrentStep("environment");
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
    eligible,
    consentComplete,
    captureAgreed,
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

  const checkStates = { pending: "pending", running: "checking", pass: "success", fail: "error", blocked: "error" } as const;
  const activeId = nextCheck ? environmentRowId(nextCheck.id) : "fullscreen";
  const ActionIcon = checkIcons[activeId] ?? ArrowRight;
  const requirementKeys: Record<string, string> = { shareScreen: "sharing", webcam: "webcam" };
  const renderCheckList = (items: CheckItem[]) => (
    <div className={styles.checkList}>
      {items.map((item) => {
        const Icon = checkIcons[item.id] ?? User;
        const hint = requirementKeys[item.id];
        const detail = item.status === "pass"
          ? item.id === "webcam" ? item.detail : undefined
          : item.detail || (hint && t(`precheck.environment.requirements.${hint}`));
        return (
          <div key={item.id} className={styles.checkItem}
            ref={item.id === activeId ? activeRow : undefined}>
            <Icon size={24} aria-hidden="true" />
            <CheckRow label={item.label}
              state={checkStates[item.status]} message={labelsByStatus[item.status]} />
            {detail && <p className={styles.checkDetail}>{detail}</p>}
            {item.status === "pass" && item.id === "shareScreen" && (
              <CapturePreview source="screen" label={t("precheck.environment.checks.sharing")} />
            )}
            {item.status === "pass" && item.id === "webcam" && (
              <CapturePreview source="webcam" label={item.label} />
            )}
          </div>
        );
      })}
    </div>
  );

  useEffect(() => {
    if (phase !== "ready" || currentStep === "identity") return;
    if (!eligible || (!resuming && !captureAgreed)) {
      setCurrentStep("identity");
    } else if (currentStep !== "rules" && !resuming && !agreed) {
      setCurrentStep("rules");
    } else if (currentStep === "confirm" && (!envAllPass || !monitoringPlan.allowed)) {
      setCurrentStep("environment");
    }
  }, [currentStep, phase, resuming, captureAgreed, agreed, eligible, envAllPass, monitoringPlan.allowed]);

  // Follow wrapped headings and language changes. Flex collapses the spacer
  // automatically when rules, validation errors or previews need the space.
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = shell.current;
    const frame = root?.querySelector("[data-layout]");
    const progress = frame?.querySelector("ol");
    const heading = progress?.parentElement?.previousElementSibling;
    if (!root || !frame || compact || !progress || typeof ResizeObserver === "undefined") return;
    const align = () => {
      const offset = progress.getBoundingClientRect().top - frame.getBoundingClientRect().top;
      root.style.setProperty("--progress-offset", offset + "px");
    };
    const observer = new ResizeObserver(align);
    observer.observe(root);
    if (heading) observer.observe(heading);
    align();
    return () => observer.disconnect();
  }, [compact, currentStep, i18n.language, phase]);

  if (phase !== "ready") {
    return <ExamStartSequence title={contest?.name ?? ""} coding={contest?.contestType === "coding"}
      onStart={() => setPhase("starting")} />;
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
      <div className={styles.preparation} ref={shell}>
        <div className={styles.preferences}><EntryPreferences /></div>
        <WizardLayout
          className={styles.wizard}
          layout="fullscreen"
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
                    icon={compact ? undefined : <ActionIcon aria-hidden="true" />} iconPosition="after"
                    data-testid="precheck-environment-primary-btn"
                    onClick={runEnvironmentChecks}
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
                  onClick={handleStart}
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
                <Choice className={styles.consent}
                  type="checkbox"
                  data-testid="precheck-monitoring-consent"
                  checked={captureAgreed}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setAcceptedCapture(checked ? captureKey : null);
                    if (!checked) {
                      clearPrecheckScreenShareHandoff(true);
                      clearPrecheckWebcamHandoff(true);
                      setEnvChecks(createEnvironmentChecks(t, checkFilter));
                      setStartGuardError(null);
                    }
                  }}
                >
                  {t("precheck.sharingConsent")}
                </Choice>
              )}
              {!eligible && renderCheckList(groupEligibilityChecks(checks, t))}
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
                  <MarkdownRenderer enableMath>{contest.rules}</MarkdownRenderer>
                </section>
              )}
              {eligible && !resuming && (
                <Choice className={styles.consent}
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
              {renderCheckList(groupEnvironmentChecks(envChecks, t))}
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
