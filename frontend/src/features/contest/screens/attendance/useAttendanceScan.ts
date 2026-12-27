import { useExamRehearsal } from "@/features/contest/contexts/ExamRehearsal";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { AttendancePhotoPolicy, AttendancePurpose } from "@/core/entities/contest.entity";
import { parseAttendanceQrValue } from "@/features/contest/attendance/attendanceQr";
import { getAttendanceErrorMessage } from "@/features/contest/attendance/attendanceErrorMessages";
import { validateAttendanceCredential } from "@/infrastructure/api/repositories/attendance.repository";
import { getContest } from "@/infrastructure/api/repositories/contest.repository";
import { useAttendancePhotos } from "./hooks/useAttendancePhotos";
import { useAttendanceFrame } from "./hooks/useAttendanceFrame";
import { useAttendanceSubmit, type AttendanceSubmitCredential } from "./hooks/useAttendanceSubmit";
import { useCameraStream } from "./hooks/useCameraStream";
import { useHaptics } from "./hooks/useHaptics";
import { useQrScanner } from "./hooks/useQrScanner";
import { deriveAttendanceStep } from "./lib/deriveAttendanceStep";
import { type AttendanceTranslate } from "./lib/photoRequirements";

function parseExpectedPurpose(value: string | null): AttendancePurpose | null {
  if (value === "check_in" || value === "check_out") return value;
  return null;
}

export function normalizeManualCode(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}

export function useAttendanceScan() {
  const { t, i18n } = useTranslation("contest");
  const { classroomId, contestId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedPurpose = parseExpectedPurpose(searchParams.get("purpose"));
  const rehearsal = useExamRehearsal();
  const tr = useCallback<AttendanceTranslate>(
    (key, defaultValue, values) => {
      const translated = values
        ? t(key, { defaultValue, ...values })
        : t(key, defaultValue);
      if (typeof translated === "string") return translated;
      return defaultValue.replace(/{{(\w+)}}/g, (_, name) =>
        String(values?.[name] ?? ""),
      );
    },
    [t],
  );

  const [expectedPurpose, setExpectedPurpose] = useState<AttendancePurpose | null>(requestedPurpose);
  const [scan, setScan] = useState<AttendanceSubmitCredential | null>(null);
  const [pendingScan, setPendingScan] = useState<AttendanceSubmitCredential | null>(null);
  const isValidating = pendingScan !== null;
  const [manualMode, setManualMode] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [photoPolicy, setPhotoPolicy] = useState<AttendancePhotoPolicy>("room");
  const [contestTitle, setContestTitle] = useState<string>("");
  const { frozenScanUrl, clearFrame, freezeFrame, capture } = useAttendanceFrame();
  const [error, setError] = useState<string | null>(null);
  const [scannedAt, setScannedAt] = useState<number | null>(null);

  const haptics = useHaptics();

  const photos = useAttendancePhotos({ tr, photoPolicy });

  const activeStep = deriveAttendanceStep({
    isDone: false,
    manualMode,
    hasScan: !!scan,
    hasReviewPhoto: !!photos.reviewPhotoRequirement,
    allPhotosCaptured: photos.allPhotosCaptured,
  });

  const cameraFacingMode: VideoFacingModeEnum =
    activeStep === "photo" ? photos.currentPhoto.facingMode : "environment";
  const cameraActive =
    (activeStep === "scan" && !isValidating) || activeStep === "photo";

  const [retry, setRetry] = useState(0);
  const { videoRef, setVideoElement, cameraState, cameraError, stopStream } = useCameraStream({
    retry,
    active: cameraActive,
    facingMode: cameraFacingMode,
    messages: {
      unsupported: t(
        "attendance.errors.cameraUnsupported",
        "此瀏覽器不支援相機存取，請改由教師協助簽到。",
      ),
      unavailable: t("rollCall.camera"),
    },
  });

  const handleQrDetected = useCallback(
    (raw: string) => {
      const parsed = raw ? parseAttendanceQrValue(raw) : null;
      if (!parsed) return false;
      const purpose = expectedPurpose ?? parsed.purpose;
      if (!purpose) return false;
      haptics("scan-success");
      setExpectedPurpose(purpose);
      setPendingScan({ purpose, token: parsed.token });
      setScannedAt(Date.now());
      setError(null);
      if (videoRef.current) void freezeFrame(videoRef.current);
      stopStream();
    },
    [expectedPurpose, freezeFrame, haptics, stopStream, videoRef]
  );

  useQrScanner({
    videoRef,
    active:
      activeStep === "scan" &&
      cameraState === "ready" &&
      !isValidating &&
      !scan &&
      !error,
    onDetected: handleQrDetected,
  });

  useEffect(() => {
    if (!contestId) return;
    let cancelled = false;
    void getContest(contestId).then((contest) => {
      if (cancelled || !contest) return;
      setPhotoPolicy(contest.attendancePhotoPolicy || "room");
      setContestTitle(contest.name || "");
      if (!rehearsal && (contest.attendanceProctorOnly || (contest.attendanceStatus && !contest.attendanceStatus.canCheckIn && !contest.attendanceStatus.canCheckOut))) {
        navigate(`/classrooms/${classroomId}/contest/${contestId}`, { replace: true });
        return;
      }
      if (!rehearsal || !requestedPurpose) {
        if (contest.attendanceStatus?.canCheckOut) setExpectedPurpose("check_out");
        else if (contest.attendanceStatus?.canCheckIn) setExpectedPurpose("check_in");
      }
    }).catch((err) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Failed to fetch contest");
    });
    return () => {
      cancelled = true;
    };
  }, [classroomId, contestId, navigate, rehearsal, requestedPurpose]);

  useEffect(() => {
    if (!pendingScan || !contestId) return;
    const credential = pendingScan;
    const wasManual = !!credential.manualCode;
    let cancelled = false;
    (async () => {
      try {
        const verified = rehearsal ? null : await validateAttendanceCredential(contestId, {
          purpose: credential.purpose,
          token: credential.token,
          manualCode: credential.manualCode,
        });
        if (cancelled) return;
        clearFrame();
        setScan(verified?.scan_token ? { purpose: verified.purpose, token: verified.scan_token } : credential);
        setPendingScan(null);
      } catch (err) {
        if (cancelled) return;
        haptics("error");
        const errorMessage = getAttendanceErrorMessage(err, tr, credential.purpose);
        setError(errorMessage);
        setPendingScan(null);
        if (wasManual) setManualMode(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearFrame, contestId, haptics, pendingScan, tr, rehearsal]);

  const submit = useAttendanceSubmit({
    rehearse: rehearsal?.recordAttendance,
    contestId,
    tr,
    haptics,
    onExpired: () => {
      // Keep the captured blobs. Verifying the new code leads straight back to confirmation.
      setScan(null);
      setManualCode("");
      clearFrame();
      setError(null);
    },
    onSuccess: stopStream,
  });

  const handleCapture = useCallback(async () => {
    if (!videoRef.current) return;
    try {
      submit.clearSubmitError();
      await capture(videoRef.current, (blob) => {
        haptics("shutter");
        photos.applyCapture(blob);
      });
    } catch {
      setError(t("attendance.errors.capturePhotoFailed", "照片擷取失敗，請重新拍攝。"));
    }
  }, [capture, haptics, photos, submit, t, videoRef]);

  const handleAcceptPhoto = useCallback(() => {
    submit.clearSubmitError();
    photos.acceptPhoto();
  }, [photos, submit]);

  const handleRetake = useCallback(() => {
    submit.clearSubmitError();
    photos.retakePhoto();
  }, [photos, submit]);

  const handleRescan = useCallback(() => {
    photos.reset();
    setScan(null);
    setPendingScan(null);
    setScannedAt(null);
    setManualMode(false);
    setManualCode("");
    clearFrame();
    setError(null);
    submit.reset();
  }, [clearFrame, photos, submit]);

  const handleManualToggle = useCallback(() => {
    stopStream();
    clearFrame();
    setManualMode(true);
    setError(null);
  }, [clearFrame, stopStream]);

  const handleManualBack = useCallback(() => {
    setManualMode(false);
    setManualCode("");
    setError(null);
  }, []);

  const handleManualSubmit = useCallback(() => {
    const normalized = normalizeManualCode(manualCode);
    if (!expectedPurpose) {
      setError(t("attendance.errors.missingPurpose", "請先從競賽主頁選擇簽到或簽退。"));
      return;
    }
    if (normalized.length !== 6) {
      setError(t("attendance.errors.manualCodeLength", "請輸入投影畫面上的 6 碼代碼。"));
      return;
    }
    setPendingScan({ purpose: expectedPurpose, manualCode: normalized });
    setScannedAt(Date.now());
    setManualMode(false);
    setError(null);
  }, [expectedPurpose, manualCode, t]);

  const handleSubmit = useCallback(() => {
    if (!scan || !photos.allPhotosCaptured) return;
    void submit.submit({
      scan,
      photoRequirements: photos.photoRequirements,
      photoBlobs: photos.photoBlobs,
    });
  }, [photos.allPhotosCaptured, photos.photoBlobs, photos.photoRequirements, scan, submit]);

  return {
    t, i18n, classroomId, contestId, navigate, requestedPurpose, rehearsal, tr,
    expectedPurpose, scan, pendingScan, isValidating, manualCode, setManualCode,
    contestTitle, frozenScanUrl, clearFrame, error, setError, scannedAt, photos,
    activeStep, cameraActive, setRetry, setVideoElement, cameraState, cameraError,
    submit, handleCapture, handleAcceptPhoto, handleRetake, handleRescan,
    handleManualToggle, handleManualBack, handleManualSubmit, handleSubmit,
  };
}
