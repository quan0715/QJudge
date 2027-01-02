import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ClassroomDetail } from "@/core/entities/classroom.entity";
import { ConfirmDialog } from "@/shared/ui/kit";
import { ClassroomContent } from "../components/ClassroomContent";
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
    <ClassroomContent>
      <div className={styles.sectionBar}>
        <h1 className={styles.sectionTitle}>{t("classroomPage.settingsTitle", "教室設定")}</h1>
      </div>
      <div>
        <ClassroomSettingsGeneralPanel classroom={classroom} onRefresh={onRefresh} onOpenDeleteConfirm={() => { if (!busy) setConfirming(true); }}
          archiveLabel={t("classroomPage.archiveClassroom", "封存教室")} />
      </div>
    </ClassroomContent>
    <ConfirmDialog open={confirming} title={t("classroomPage.archiveClassroom", "封存教室")}
      body={t("classroomPage.archiveConfirm", "確定要封存「{{name}}」？", { name: classroom.name })}
      confirmLabel={t("classroomPage.archive", "封存")} cancelLabel={t("common:button.cancel", "取消")}
      danger onCancel={() => setConfirming(false)} onConfirm={() => void archive()} />
  </>;
}
