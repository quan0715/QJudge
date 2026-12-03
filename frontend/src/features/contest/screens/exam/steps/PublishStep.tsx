import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { updateContest } from "@/infrastructure/api/repositories";
import { Button, ConfirmDialog } from "@/shared/ui/kit";
import { useConfirmModal } from "@/shared/ui/modal";
import { InlinePreparationCommandCenter } from "../../../components/admin/AdminPreparationCommandCenter";
import { useContest, useContestAdmin } from "../../../contexts";
import { useExamPublishWarning } from "../../../hooks/useExamPublishWarning";
import type { AdminPanelProps } from "../../../modules/types";
import { ContestSettingsOverlay } from "../../admin/panels/AdminContestSettingsScreen";
import { buildAdminPreparationOverview } from "../../admin/panels/adminOverviewDashboard.model";
import { ExamHeaderActions } from "../ExamWorkspaceSlots";
import styles from "./PublishResults.module.scss";

export default function PublishStep({ contest, onPreview }: AdminPanelProps) {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");
  const { refreshContest } = useContest();
  const { participants } = useContestAdmin();
  const { confirm, modalProps } = useConfirmModal();
  const loadWarning = useExamPublishWarning(contest?.id, contest?.contestType);
  const settings = useRef<{ prepare: () => Promise<Pick<ContestDetail, "startTime" | "endTime">> }>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!contest) return null;
  const exam = contest;
  const draft = exam.status === "draft";
  const label = t(draft ? "examWorkspace.steps.publish" : "examWorkspace.publish.retract");
  const data = buildAdminPreparationOverview({ contest: exam, participants, tr: (key, fallback, values) => t(key, { defaultValue: fallback, ...values }) });
  async function toggleStatus() {
    if (busy || !exam.permissions?.canToggleStatus) return;
    setBusy(true);
    setError("");
    try {
      const dates = await settings.current?.prepare();
      if (draft) {
        const readiness = dates ? buildAdminPreparationOverview({ contest: { ...exam, ...dates }, participants }) : data;
        if (!readiness.canPublish) {
          setError(t("adminOverview.preparation.blockedBySchedule"));
          return;
        }
        if (!readiness.checklist.some((item) => item.key === "problems" && item.level === "done")) {
          const proceed = await confirm({
            title: t("examWorkspace.publish.emptyTitle"), body: t("adminOverview.preparation.confirm.publishWithoutProblemsBody"),
            confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"), cancelLabel: tc("button.cancel"),
          });
          if (!proceed) return;
        }
        const warning = await loadWarning();
        if (warning && !await confirm({
          title: t("settings.publishCheck.title"), body: warning,
          confirmLabel: t("adminOverview.preparation.confirm.publishAnyway"), cancelLabel: tc("button.cancel"),
        })) return;
      } else if (!await confirm({
        title: t("examWorkspace.publish.retractTitle"), body: t("examWorkspace.publish.retractBody"),
        confirmLabel: label, cancelLabel: tc("button.cancel"), danger: true,
      })) return;
      await updateContest(exam.id, { status: draft ? "published" : "draft" });
      await refreshContest();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("adminOverview.actions.publishContestFailed"));
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.settings}>
    <ExamHeaderActions>
      {onPreview && <Button onClick={onPreview}>{t("examWorkspace.publish.preview")}</Button>}
      <Button kind={draft ? "primary" : "secondary"} disabled={busy || !exam.permissions?.canToggleStatus} onClick={() => void toggleStatus()}>{label}</Button>
    </ExamHeaderActions>
    {error && <p role="alert">{error}</p>}
    <InlinePreparationCommandCenter data={data} />
    <ContestSettingsOverlay open presentation="inline" settingsRef={settings} onClose={() => {}} />
    <ConfirmDialog {...modalProps} confirmLabel={modalProps.confirmLabel ?? tc("button.confirm")} cancelLabel={modalProps.cancelLabel ?? tc("button.cancel")} />
  </div>;
}
