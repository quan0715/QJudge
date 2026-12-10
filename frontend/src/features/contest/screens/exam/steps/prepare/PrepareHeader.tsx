import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { Launch } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getExamPreviewPath } from "@/features/contest/domain/contestRoutePolicy";
import { computeExamDurationMinutes } from "@/features/contest/domain/examPublishConfig";
import { Button, ConfirmDialog, ToolbarDivider } from "@/shared/ui/kit";
import { ExamHeaderActions } from "../../ExamWorkspaceSlots";
import { MoreMenu, type MoreAction } from "./MoreMenu";
import { canUnpublish } from "./prepareModel";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

/** The prepare phase's header tools, shared by the overview and the settings page: save state, rare actions, and publishing. */
export function PrepareHeader({ contest, settings, now }: { contest: ContestDetail; settings: PrepareSettings; now: number }) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { classroomId = "" } = useParams();
  const draft = settings.draft;
  if (!draft) return null;
  const isDraft = contest.status === "draft";
  const minutes = computeExamDurationMinutes(draft.startTime, draft.endTime);
  const canPublish = minutes !== null && minutes > 0;
  const more: MoreAction[] = [
    ...(contest.permissions?.canToggleStatus && canUnpublish(contest.status, contest.startTime, now)
      ? [{ key: "unpublish", label: t("examWorkspace.publish.retract", "取消發布"), disabled: settings.busy, onSelect: () => void settings.toggleStatus() }]
      : []),
    ...(contest.permissions?.canDeleteContest
      ? [{ key: "delete", label: t("examWorkspace.prepare.deleteExam", "刪除考試"), onSelect: () => void settings.deleteExam() }]
      : []),
  ];
  const saveText = settings.saveStatus === "saving" ? t("examWorkspace.publish.saving", "儲存中…")
    : settings.saveStatus === "saved" ? t("examWorkspace.publish.saved", "已儲存") : null;

  return (
    <>
      <ExamHeaderActions>
        <div className={styles.headerTools} data-flush-edge>
          {saveText && <span className={styles.headerStatus}>{saveText}</span>}
          {classroomId && (
            <>
              {saveText && <ToolbarDivider />}
              <a className={styles.headerLink} href={getExamPreviewPath(classroomId, contest.id)} target="_blank" rel="noopener">
                {t("examWorkspace.prepare.studentPreview", "學生預覽")}
                <Launch size={14} aria-hidden="true" />
              </a>
            </>
          )}
          {more.length > 0 && <><ToolbarDivider /><MoreMenu label={t("examWorkspace.prepare.path.more", "更多動作")} actions={more} /></>}
          {isDraft && (
            <>
              <ToolbarDivider />
              <div className={styles.headerPrimary}>
                <Button kind="primary" disabled={settings.busy || !canPublish || !contest.permissions?.canToggleStatus}
                  onClick={() => void settings.toggleStatus()}>
                  {t("examWorkspace.prepare.publishExam", "發布考試")}
                </Button>
              </div>
            </>
          )}
        </div>
      </ExamHeaderActions>
      {settings.error && <p role="alert" className={styles.alert}>{settings.error}</p>}
      {settings.erroredFields.length > 0 && (
        <div role="alert" className={styles.alert}>
          <span>{t("examWorkspace.saveFailed", "儲存失敗")}</span>
          <button type="button" className={styles.retry} onClick={settings.retryErrored}>{t("examWorkspace.editConfirm.retry", "重試")}</button>
        </div>
      )}
      <ConfirmDialog
        {...settings.confirmModalProps}
        confirmLabel={settings.confirmModalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={settings.confirmModalProps.cancelLabel ?? tc("button.cancel")}
      />
    </>
  );
}
