import React from "react";
import { Dialog, DialogAction, DialogBar, DialogBody, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { CheckmarkFilled, ScreenOff, VideoOff } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import {
  isSensorRecoverableByModal,
  type ExamSensorSource,
} from "@/features/contest/domain/examSensorStatus";
import styles from "./ExamModals.module.scss";

interface ExamModalsProps {
  showUnlockNotification: boolean;
  onUnlockContinue: () => void;
  /**
   * The one sensor the student must deal with, from
   * `resolveActiveExamSensorSource`. At most one recovery modal opens for it.
   */
  recoverySource?: ExamSensorSource | null;
  onRecoverFullscreen?: () => void;
  isRequestingScreenShare?: boolean;
  onScreenShareReacquire?: () => void;
  isRequestingWebcam?: boolean;
  onWebcamReacquire?: () => void;
}

export const ExamModals: React.FC<ExamModalsProps> = ({
  showUnlockNotification,
  onUnlockContinue,
  recoverySource = null,
  onRecoverFullscreen,
  isRequestingScreenShare = false,
  onScreenShareReacquire,
  isRequestingWebcam = false,
  onWebcamReacquire,
}) => {
  const { t } = useTranslation("contest");
  const activeSource = isSensorRecoverableByModal(recoverySource)
    ? recoverySource
    : null;
  const showScreenShareRecovery = activeSource === "screen_share";
  const showWebcamRecovery = activeSource === "webcam";
  const showSensorWarning =
    activeSource === "fullscreen" ||
    activeSource === "mouse_leave" ||
    activeSource === "multiple_displays";

  return (
    <>
      {showSensorWarning && (
        <Notice
          testId="exam-recovery-modal"
          title={recoverySource === "multiple_displays"
            ? t("exam.multiDisplayRecoveryTitle", "偵測到多螢幕")
            : recoverySource === "mouse_leave" ? t("exam.mouseLeaveRecoveryTitle") : t("exam.fullscreenRecoveryTitle")}
          description={recoverySource === "multiple_displays"
            ? t("exam.multiDisplaySensorWarning", "偵測到多螢幕，請回到單一顯示器。")
            : recoverySource === "mouse_leave"
              ? t("exam.mouseLeaveSensorWarning", "偵測到游標離開考試視窗，請回到考試頁面。")
              : t("exam.fullscreenSensorWarning", "請回到全螢幕模式繼續作答。")}
          hint={t("exam.stayInExamPage")}
          buttonId="exam-recovery-confirm-btn"
          action={recoverySource === "fullscreen" ? t("exam.returnToFullscreen") : t("exam.iUnderstand")}
          disabled={recoverySource !== "fullscreen"}
          onAction={recoverySource === "fullscreen" ? onRecoverFullscreen : undefined}
          allowEscape
        />
      )}
      {showUnlockNotification && (
        <Notice
          testId="exam-unlock-modal"
          title={t("exam.unlocked")}
          icon={<CheckmarkFilled size={20} />}
          heading={t("exam.examUnlockedTitle")}
          description={t("exam.examUnlockedDesc")}
          hint={t("exam.followRulesReminder")}
          buttonId="exam-unlock-continue-btn"
          action={t("exam.continueExam")}
          onAction={onUnlockContinue}
          allowEscape
          success
        />
      )}
      {showScreenShareRecovery && (
        <Notice
          testId="exam-screen-share-modal"
          title={t("exam.screenShareLostTitle")}
          icon={<ScreenOff size={20} />}
          heading={t("exam.screenShareLostHeading")}
          description={t("exam.screenShareLostDesc")}
          hint={t("exam.screenShareSensorWarning", "請重新分享螢幕以恢復監考來源。")}
          buttonId="exam-screen-share-reshare-btn"
          action={isRequestingScreenShare ? t("exam.requestingScreenShare") : t("exam.reshareScreen")}
          disabled={isRequestingScreenShare}
          onAction={onScreenShareReacquire}
        />
      )}
      {showWebcamRecovery && (
        <Notice
          testId="exam-webcam-recovery-modal"
          title={t("exam.webcamLostTitle", "Webcam 連線中斷")}
          icon={<VideoOff size={20} />}
          heading={t("exam.webcamLostHeading", "Webcam 已停止運作")}
          description={t("exam.webcamLostDesc", "系統偵測到 Webcam 連線中斷，請確認攝影機未被其他程式佔用。")}
          hint={t("exam.webcamSensorWarning", "請重新授權 Webcam 以恢復監考來源。")}
          buttonId="exam-webcam-recovery-btn"
          action={isRequestingWebcam ? t("exam.requestingWebcam", "正在請求 Webcam…") : t("exam.reauthorizeWebcam", "重新授權 Webcam")}
          disabled={isRequestingWebcam}
          onAction={onWebcamReacquire}
        />
      )}
    </>
  );
};

interface NoticeProps {
  testId: string;
  title: string;
  heading?: string;
  icon?: React.ReactNode;
  description: string;
  hint: string;
  buttonId: string;
  action: string;
  onAction?: () => void;
  disabled?: boolean;
  allowEscape?: boolean;
  success?: boolean;
}

function Notice({ testId, title, heading, icon, description, hint, buttonId, action, onAction, disabled, allowEscape, success }: NoticeProps) {
  return (
    <Dialog open testId={testId} size="sm" preventCloseOnClickOutside
      onClose={() => { if (allowEscape && !disabled) onAction?.(); }}>
      <DialogBar><DialogTitle>{title}</DialogTitle></DialogBar>
      <DialogBody className={styles.content}>
        {heading && <h3 className={success ? styles.success : styles.danger}>{icon}{heading}</h3>}
        <p>{description}</p>
        <p className={styles.hint}>{hint}</p>
      </DialogBody>
      <DialogFooter>
        <DialogAction data-testid={buttonId} kind={success ? "primary" : "danger"} disabled={disabled} onClick={onAction}>
          {action}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
