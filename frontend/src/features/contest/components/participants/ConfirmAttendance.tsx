import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { createAttendanceEvent } from "@/infrastructure/api/repositories/attendance.repository";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import { useToast } from "@/shared/contexts/ToastContext";
import { useContestAdmin } from "../../contexts";
import { getAttendanceErrorCode } from "../../attendance/attendanceErrorMessages";

export function ConfirmAttendance({ contestId, student, onDone, patrol }: {
  contestId: string;
  student: ContestParticipant;
  patrol?: boolean;
  onDone?: () => void;
}) {
  const { t } = useTranslation("contest");
  const { refreshParticipants } = useContestAdmin();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const leaving = !patrol && student.examStatus === "submitted";
  const complete = (leaving ? student.checkOutState : student.checkInState) === "confirmed";
  const doneLabel = t(leaving ? "rollCall.out" : "rollCall.in");
  if (complete) return <StatusIndicator tone="success">{doneLabel}</StatusIndicator>;
  if (!patrol && !leaving && student.examStatus !== "not_started") {
    return <StatusIndicator tone="warning">{t(`examStatus.${student.examStatus}`)}</StatusIndicator>;
  }

  const confirm = async () => {
    setBusy(true);
    try {
      await createAttendanceEvent(contestId, {
        mode: "teacher_assisted", user_id: student.userId,
        purpose: leaving ? "check_out" : "check_in", reason: "In-person identity verification",
      });
      showToast({ kind: "success", title: doneLabel, subtitle: student.displayName || student.username });
      onDone?.();
    } catch (error) {
      const code = getAttendanceErrorCode(error);
      const duplicate = code === "attendance_check_in_already_completed" || code === "attendance_check_out_already_completed";
      showToast({ kind: duplicate ? "info" : "error", title: duplicate ? doneLabel : t("rollCall.failed"), subtitle: student.username });
      if (duplicate) onDone?.();
    } finally {
      await refreshParticipants();
      setBusy(false);
    }
  };
  return <Button kind="primary" disabled={busy} onClick={() => void confirm()}>
    {t(patrol ? "patrol.confirm" : leaving ? "rollCall.confirmOut" : "rollCall.confirmIn")}
  </Button>;
}
