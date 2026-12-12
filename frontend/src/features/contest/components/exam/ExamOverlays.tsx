import React from "react";
import { Button } from "@carbon/react";
import { Locked } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { getExamLockReason } from "../../constants/eventTaxonomy";
import styles from "./ExamOverlays.module.scss";

interface ExamOverlaysProps {
  showLockScreen: boolean;
  lockReason?: string;
  onBackToContest: () => void;
}

export const ExamOverlays: React.FC<ExamOverlaysProps> = ({
  showLockScreen,
  lockReason,
  onBackToContest,
}) => {
  const { t } = useTranslation("contest");

  return (
    <>
      {showLockScreen && (
        <div className={styles.lockBackdrop} data-testid="exam-lock-overlay">
          <div className={styles.lockPanel} data-testid="exam-lock-panel">
            <div className={styles.lockHeader}>
              <div className={styles.lockIconWrap}>
                <Locked size={28} className={styles.lockIcon} />
              </div>
              <div>
                <h1 className={styles.lockTitle}>{t("exam.answerLocked")}</h1>
                <p className={styles.lockReason}>
                  {getExamLockReason(t, lockReason)}
                </p>
              </div>
            </div>

            <section className={styles.noticeSection}>
              <p className={styles.noticeText}>{t("exam.contactProctorToUnlock")}</p>
            </section>

            <div className={styles.actionSection}>
              <Button kind="primary" onClick={onBackToContest}>
                <span data-testid="exam-lock-back-dashboard-btn">
                {t("exam.backToDashboard")}
                </span>
              </Button>
              <p className={styles.actionHint}>{t("exam.canViewButNoAnswer")}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
