import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogFooter, DialogTitle, TextArea } from "@/shared/ui/kit";
import { Disclosure, ClipboardList, Locked, Unlocked } from "@popcornt/ui";
import { ConfirmModal } from "@/shared/ui/modal";
import type { ContestDetail, ParticipantDashboard } from "@/core/entities/contest.entity";
import { useParticipantActions } from "../../../hooks/useParticipantActions";
import styles from "./StudentDrawer.module.scss";

type Props = {
  classroomId: string;
  contest: ContestDetail;
  studentId: string;
  dashboard: ParticipantDashboard;
  running: boolean;
  seat?: string;
  patrol?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onChanged: () => Promise<void>;
  /** Told whenever one of the action dialogs opens or closes, so the caller can pause its own keys. */
  onModalChange?: (open: boolean) => void;
};

/** What a proctor can do to one student: unlock, lock with a reason, hand in for them, or reopen. */
export function ProctorActions({ classroomId, contest, studentId, dashboard, running, seat, patrol, onChanged, onModalChange, onBusyChange }: Props) {
  const { t } = useTranslation("contest");
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockReason, setLockReason] = useState("");
  const [confirmAttempt, setConfirmAttempt] = useState<string | null>(null);
  const [forceSubmitOpen, setForceSubmitOpen] = useState(false);
  const actions = useParticipantActions({ contestId: contest.id, userId: studentId, classroomId, onChanged });
  const { displayName, username } = dashboard.participant;
  const identity = [seat, displayName !== username && displayName, username].filter(Boolean).join(" · ");
  useEffect(() => {
    onBusyChange?.(actions.busy);
    return () => onBusyChange?.(false);
  }, [actions.busy, onBusyChange]);
  const canManage = Boolean(dashboard.actions?.canEditStatus || contest.permissions?.canEditContest);
  const status = dashboard.participant.examStatus;
  const showUnlock = Boolean(dashboard.actions?.canUnlock || (canManage && status === "locked"));
  const showLock = running && canManage && status === "in_progress";
  const showForceSubmit = running && canManage && (status === "in_progress" || status === "paused" || status === "locked");
  const showReopen = Boolean(dashboard.actions?.canReopenExam);
  const retakeAttempt = dashboard.actions?.retakeAttemptId;
  const retakeAsking = Boolean(retakeAttempt && retakeAttempt === confirmAttempt);
  // A refresh can take an action away while its dialog is open; close it so the caller's keys come back.
  const lockAsking = lockModalOpen && showLock;
  const forceAsking = forceSubmitOpen && showForceSubmit;
  const modalOpen = retakeAsking || lockAsking || forceAsking || actions.confirmModalProps.open;

  if (confirmAttempt && !retakeAsking) setConfirmAttempt(null);
  if (lockModalOpen && !showLock) setLockModalOpen(false);
  if (forceSubmitOpen && !showForceSubmit) setForceSubmitOpen(false);
  useEffect(() => { onModalChange?.(modalOpen); }, [modalOpen, onModalChange]);

  if (!showUnlock && !showLock && !showForceSubmit && !showReopen && !retakeAttempt) {
    return patrol && status !== "paused" ? <p role="status">{t("patrol.noActions")}</p> : null;
  }
  const forceSubmit = (
    <Button size="sm" disabled={actions.busy} onClick={() => setForceSubmitOpen(true)}>
      {t("examWorkspace.students.proctorActions.forceSubmit")}
    </Button>
  );

  const submitLock = async () => {
    if (await actions.lock(lockReason)) {
      setLockModalOpen(false);
      setLockReason("");
    }
  };
  const submitForce = async () => {
    if (actions.busy) return;
    if (await actions.updateStatus("submitted", "")) setForceSubmitOpen(false);
  };

  return <section className={styles.proctorActions} aria-label={t("examWorkspace.students.proctorActions.title")}>
    {!patrol && <h3 className={styles.sectionTitle}>{t("examWorkspace.students.proctorActions.title")}</h3>}
    <div className={styles.actionButtons}>
      {showUnlock && (
        <Button size="sm" disabled={actions.busy} onClick={() => void actions.unlock()}>
          <Unlocked size={16} aria-hidden="true" />
          {t("examWorkspace.students.proctorActions.unlock")}
        </Button>
      )}
      {showLock && (
        <Button size="sm" disabled={actions.busy} onClick={() => setLockModalOpen(true)}>
          <Locked size={16} aria-hidden="true" />
          {t("examWorkspace.students.proctorActions.lock")}
        </Button>
      )}
      {showForceSubmit && (patrol ? (
        <Disclosure compact label="" panelLabel={t("dashboard.moreActions")} summary={t("dashboard.moreActions")}>
          {forceSubmit}
        </Disclosure>
      ) : forceSubmit)}
      {showReopen && (
        <Button size="sm" disabled={actions.busy} onClick={() => void actions.reopen()}>
          <ClipboardList size={16} aria-hidden="true" />
          {t("examWorkspace.students.proctorActions.reopen")}
        </Button>
      )}
      {retakeAttempt && (
        <Button size="sm" kind="secondary" disabled={actions.busy} onClick={() => setConfirmAttempt(retakeAttempt)}>
          {t("examWorkspace.students.proctorActions.retake")}
        </Button>
      )}
    </div>
    {retakeAsking && retakeAttempt && (
      <ConfirmModal
        open
        title={t("examWorkspace.students.proctorActions.confirmRetake")}
        body={<><strong>{identity}</strong><br />{t("examWorkspace.students.proctorActions.retakeBody", {
          minutes: contest.individualDurationMinutes,
        })}</>}
        confirmLabel={t("examWorkspace.students.proctorActions.retake")}
        cancelLabel={t("button.cancel", "取消")}
        danger
        onConfirm={async () => {
          if (actions.busy) return;
          if (await actions.retake(retakeAttempt)) setConfirmAttempt(null);
        }}
        onCancel={() => { if (!actions.busy) setConfirmAttempt(null); }}
      />
    )}
    {lockModalOpen && (
      <Dialog open size="sm" onClose={() => { if (!actions.busy) setLockModalOpen(false); }}>
        <DialogBar>
          <DialogTitle>{t("proctoringPanel.manualLockModalTitle", "鎖定參賽者")}</DialogTitle>
        </DialogBar>
        <DialogBody>
          <p>{identity}</p>
          <TextArea
            id={"proctor-lock-reason-" + studentId}
            label={t("proctoringPanel.manualLockReasonLabel", "鎖定原因")}
            value={lockReason}
            maxLength={500}
            rows={3}
            disabled={actions.busy}
            onChange={(event) => setLockReason(event.target.value)}
          />
        </DialogBody>
        <DialogFooter>
          <DialogCancel disabled={actions.busy} onClick={() => setLockModalOpen(false)}>{t("button.cancel", "取消")}</DialogCancel>
          <DialogAction kind="danger" disabled={actions.busy} onClick={() => void submitLock()}>
            {actions.busy ? t("action.loading", "連線中...") : t("examWorkspace.students.proctorActions.lock")}
          </DialogAction>
        </DialogFooter>
      </Dialog>
    )}
    {forceSubmitOpen && (
      <ConfirmModal
        open
        title={t("examWorkspace.students.proctorActions.confirmForceSubmitTitle")}
        body={<><strong>{identity}</strong><br />{t("examWorkspace.students.proctorActions.confirmForceSubmitBody")}</>}
        confirmLabel={t("examWorkspace.students.proctorActions.forceSubmit")}
        cancelLabel={t("button.cancel", "取消")}
        danger
        onConfirm={() => void submitForce()}
        onCancel={() => { if (!actions.busy) setForceSubmitOpen(false); }}
      />
    )}
    {actions.confirmModalProps.open && <ConfirmModal {...actions.confirmModalProps} body={identity} />}
  </section>;
}
