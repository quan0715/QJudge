import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { Launch } from "@carbon/icons-react";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getExamPreviewPath } from "@/features/contest/domain/contestRoutePolicy";
import { ConfirmDialog, ToolbarDivider } from "@/shared/ui/kit";
import { ExamHeaderActions } from "../../ExamWorkspaceSlots";
import { MoreMenu, type MoreAction } from "./MoreMenu";
import type { PrepareSettings } from "./usePrepareSettings";
import styles from "./PrepareOverview.module.scss";

/** The prepare phase's header tools: how saving went, the student preview, and rare actions. Publishing lives on the publish check tab. */
export function PrepareHeader({ contest, settings }: { contest: ContestDetail; settings: PrepareSettings }) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { classroomId = "" } = useParams();
  const draft = settings.draft;
  if (!draft) return null;
  const more: MoreAction[] = [
    ...(contest.permissions?.canDeleteContest
      ? [{ key: "delete", label: t("examWorkspace.prepare.deleteExam", "刪除考試"), onSelect: () => void settings.deleteExam() }]
      : []),
  ];
  // Errors take the save status's place, so the page has one spot for how saving went.
  const failed = settings.erroredFields.length > 0;
  const errorText = settings.error || (failed ? t("examWorkspace.saveFailed", "儲存失敗") : "");
  const saveText = errorText ? null
    : settings.saveStatus === "saving" ? t("examWorkspace.publish.saving", "儲存中…")
      : settings.saveStatus === "saved" ? t("examWorkspace.publish.saved", "已儲存") : null;

  return (
    <>
      <ExamHeaderActions>
        <div className={styles.headerTools} data-flush-edge>
          {errorText && <span role="alert" className={styles.headerStatus} data-tone="danger">{errorText}</span>}
          {failed && !settings.conflict && (
            <>
              <ToolbarDivider />
              <button type="button" data-navigation="" className={styles.headerButton} onClick={settings.retryErrored}>
                {t("examWorkspace.editConfirm.retry", "重試")}
              </button>
            </>
          )}
          {saveText && <span className={styles.headerStatus}>{saveText}</span>}
          {classroomId && (
            <>
              {(saveText || errorText) && <ToolbarDivider />}
              <a className={styles.headerLink} href={getExamPreviewPath(classroomId, contest.id)} target="_blank" rel="noopener">
                {t("examWorkspace.prepare.studentPreview", "學生預覽")}
                <Launch size={14} aria-hidden="true" />
              </a>
            </>
          )}
          {more.length > 0 && <><ToolbarDivider /><MoreMenu label={t("examWorkspace.prepare.path.more", "更多動作")} actions={more} /></>}
        </div>
      </ExamHeaderActions>
      <ConfirmDialog
        {...settings.confirmModalProps}
        confirmLabel={settings.confirmModalProps.confirmLabel ?? tc("button.confirm")}
        cancelLabel={settings.confirmModalProps.cancelLabel ?? tc("button.cancel")}
      />
    </>
  );
}
