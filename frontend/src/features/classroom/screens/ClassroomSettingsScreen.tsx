import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { ConfirmDialog, PageHeader } from "@/shared/ui/kit";
import { ClassroomSettingsGeneralPanel } from "../components/ClassroomSettingsGeneralPanel";
import styles from "./TeacherClassroomScreen.module.scss";

type Props = { classroom: ClassroomDetail; onRefresh: () => Promise<void>; onArchive: () => Promise<void> };

export function ClassroomSettingsScreen({ classroom, onRefresh, onArchive }: Props) {
  const { t } = useTranslation("classroom");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  async function archive() {
    if (busy) return;
    setBusy(true);
    setConfirming(false);
    try { await onArchive(); } finally { setBusy(false); }
  }
  return <>
    <PageHeader variant="classroom" title={t("classroomPage.settingsTitle", "教室設定")} meta={classroom.name} />
    <div className={styles.content}>
      <ClassroomSettingsGeneralPanel classroom={classroom} onRefresh={onRefresh} onOpenDeleteConfirm={() => { if (!busy) setConfirming(true); }}
        archiveLabel={t("classroomPage.archiveClassroom", "封存教室")} />
    </div>
    <ConfirmDialog open={confirming} title={t("classroomPage.archiveClassroom", "封存教室")}
      body={t("classroomPage.archiveConfirm", "確定要封存「{{name}}」？", { name: classroom.name })}
      confirmLabel={t("classroomPage.archive", "封存")} cancelLabel={t("common:button.cancel", "取消")}
      danger onCancel={() => setConfirming(false)} onConfirm={() => void archive()} />
  </>;
}
