import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button, Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { ConfirmAttendance } from "./ConfirmAttendance";
import { useTranslation } from "react-i18next";

import type { ContestParticipant } from "@/core/entities/contest.entity";
import { parseStudentLocatorQrValue } from "@/features/contest/attendance/attendanceQr";
import { useCameraStream } from "@/features/contest/screens/attendance/hooks/useCameraStream";
import { useQrScanner } from "@/features/contest/screens/attendance/hooks/useQrScanner";
import styles from "./ParticipantQrScanButton.module.scss";

interface ParticipantQrScanButtonProps {
  contestId: string;
  participants: ContestParticipant[];
  patrol?: boolean;
  onSelect: (userId: string) => void;
  /** Draws the button that opens the scanner, for bars with their own button style; it gets the label and the opener. */
  renderTrigger: (label: string, open: () => void) => ReactNode;
}

export default function ParticipantQrScanButton({ contestId, participants, onSelect, renderTrigger, patrol }: ParticipantQrScanButtonProps) {
  const { t } = useTranslation("contest");
  const [open, setOpen] = useState(false);
  const [selected, select] = useState<string | null>(null);
  const [error, setError] = useState("");
  const last = useRef("");
  const student = participants.find(item => String(item.userId) === selected);
  const close = () => {
    setOpen(false);
    select(null);
    last.current = "";
    setError("");
  };
  const { videoRef, setVideoElement, cameraState, cameraError } = useCameraStream({
    active: open,
    facingMode: "environment",
    messages: {
      unavailable: t(
        "adminOverview.command.participants.studentQr.cameraUnavailable",
        "無法使用相機，請改用搜尋欄選取學生。",
      ),
    },
  });

  const handleDetected = useCallback((raw: string) => {
    // The last card can still be in front of the lens after confirmation.
    if (last.current === raw) return false;
    last.current = raw;
    const parsed = parseStudentLocatorQrValue(raw);
    if (!parsed || parsed.contestId !== contestId) {
      setError(t("rollCall.invalid"));
      return false;
    }
    if (!participants.some(item => String(item.userId) === parsed.userId)) {
      setError(t("rollCall.notFound"));
      return false;
    }
    setError("");
    select(parsed.userId);
    return true;
  }, [contestId, participants, t]);

  useQrScanner({ videoRef, active: open && !student && cameraState === "ready", onDetected: handleDetected });

  const triggerLabel = t("adminOverview.screen.actions.studentQrScan", "掃描學生 QR");

  return (
    <>
      {renderTrigger(triggerLabel, () => setOpen(true))}
      <Dialog open={open} onClose={close}>
        <DialogBar>
          <DialogTitle>{triggerLabel}</DialogTitle>
          <DialogClose label={t("examWorkspace.students.close")} />
        </DialogBar>
        <DialogBody>
          <div className={styles.studentQrScanner}>
            <div hidden={!!student}>
              <div className={styles.studentQrScannerViewport}>
                {cameraState === "unavailable" ? <p>{cameraError}</p> :
                  <video ref={setVideoElement} className={styles.studentQrScannerVideo} muted playsInline autoPlay />}
              </div>
              <p role="status">{error || (cameraState === "ready" ? t("rollCall.ready") : "")}</p>
            </div>
            {student && <>
              <strong>{student.displayName || student.username}</strong>
              <span>{[student.displayName && student.displayName !== student.username && student.username, student.email].filter(Boolean).join(" · ")}</span>
              <ConfirmAttendance patrol={patrol} key={student.userId} contestId={contestId} student={student} onDone={() => select(null)} />
              <Button kind="secondary" onClick={() => select(null)}>{t("rollCall.next")}</Button>
              <Button kind="ghost" onClick={() => { close(); onSelect(student.userId); }}>{t("rollCall.details")}</Button>
            </>}
          </div>
        </DialogBody>
      </Dialog>
    </>
  );
}
