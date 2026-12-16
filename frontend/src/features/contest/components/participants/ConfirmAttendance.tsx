import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { createAttendanceEvent } from "@/infrastructure/api/repositories/attendance.repository";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import { useToast } from "@/shared/contexts/ToastContext";
import { useContestAdmin } from "../../contexts";
import { getAttendanceErrorCode } from "../../attendance/attendanceErrorMessages";

export function ConfirmAttendance({ contestId, student, onDone, patrol, seat, note, photo, onBusy }: {
  contestId: string;
  student: ContestParticipant;
  patrol?: boolean;
  seat?: string;
  note?: string;
  photo?: Blob;
  onBusy?(busy: boolean): void;
  onDone?: () => void;
}) {
  const { t } = useTranslation("contest");
  const { refreshParticipants } = useContestAdmin();
  const { showToast } = useToast();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const leaving = !patrol && student.examStatus === "submitted";
  const complete = (leaving ? student.checkOutState : student.checkInState) === "confirmed";
  const doneLabel = t(leaving ? "rollCall.out" : "rollCall.in");
  if (complete) return <StatusIndicator tone="success">{doneLabel}</StatusIndicator>;
  if (!patrol && !leaving && student.examStatus !== "not_started") {
    return <StatusIndicator tone="warning">{t(`examStatus.${student.examStatus}`)}</StatusIndicator>;
  }

  const confirm = async () => {
    setFailed(false);
    setBusy(true);
    onBusy?.(true);
    try {
      await createAttendanceEvent(contestId, {
        mode: "teacher_assisted", user_id: student.userId,
        ...(patrol && note?.trim() ? { patrol_note: note.trim() } : {}),
        ...(patrol && photo ? { patrol_photo: photo } : {}),
        purpose: leaving ? "check_out" : "check_in", reason: "In-person identity verification",
      });
      showToast({ kind: "success", title: doneLabel, subtitle: [seat, student.displayName || student.username].filter(Boolean).join(" · ") });
      onDone?.();
    } catch (error) {
      const code = getAttendanceErrorCode(error);
      const duplicate = code === "attendance_check_in_already_completed" || code === "attendance_check_out_already_completed";
      if (patrol && !duplicate) setFailed(true);
      else showToast({
        kind: duplicate ? "info" : "error",
        title: duplicate && (photo || note?.trim()) ? t("patrol.alreadyConfirmed") : duplicate ? doneLabel : t("rollCall.failed"),
        subtitle: student.username,
      });
      if (duplicate) onDone?.();
    } finally {
      await refreshParticipants();
      setBusy(false);
      onBusy?.(false);
    }
  };
  return <>
    {failed && <p role="alert">{t("rollCall.failed")}</p>}
    <Button kind="primary" disabled={busy} onClick={() => void confirm()}>
      {t(patrol ? "patrol.confirm" : leaving ? "rollCall.confirmOut" : "rollCall.confirmIn")}
    </Button>
  </>;
}
