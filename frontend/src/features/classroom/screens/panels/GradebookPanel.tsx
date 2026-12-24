import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Report } from "@/shared/ui/kit/TeacherIcons";
import type {
  ClassroomDetail,
  ClassroomGradebook,
} from "@/core/entities/classroom.entity";
import {
  exportClassroomGradebook,
  getClassroomGradebook,
} from "@/infrastructure/api/repositories/classroom.repository";
import { useToast } from "@/shared/contexts/ToastContext";
import { EmptyState } from "@/shared/ui/EmptyState";
import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import { GradebookTable } from "../../components/GradebookTable";
import styles from "./GradebookPanel.module.scss";

interface GradebookPanelProps {
  classroom: ClassroomDetail;
}

/** `gradebook: null` means loading that classroom failed. */
interface GradebookResult {
  classroomId: string;
  gradebook: ClassroomGradebook | null;
}

export const GradebookPanel: React.FC<GradebookPanelProps> = ({ classroom }) => {
  const { t } = useTranslation("classroom");
  const { showToast } = useToast();
  const [result, setResult] = useState<GradebookResult | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getClassroomGradebook(classroom.id).then(
      (gradebook) => {
        if (!cancelled) setResult({ classroomId: classroom.id, gradebook });
      },
      () => {
        if (!cancelled) setResult({ classroomId: classroom.id, gradebook: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [classroom.id]);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      await exportClassroomGradebook(classroom.id);
    } catch {
      showToast({
        kind: "error",
        title: t("gradebook.exportFailed", "匯出失敗"),
      });
    } finally {
      setExporting(false);
    }
  }, [classroom.id, showToast, t]);

  const current = result?.classroomId === classroom.id ? result : null;

  if (!current) {
    return <GradebookSkeleton label={t("gradebook.loading", "載入成績總表中")} />;
  }

  if (!current.gradebook) {
    return (
      <EmptyState
        icon={Report}
        title={t("gradebook.loadFailed", "無法載入成績總表")}
      />
    );
  }

  return (
    <GradebookTable
      gradebook={current.gradebook}
      onExport={() => {
        void handleExport();
      }}
      exporting={exporting}
    />
  );
};

const SKELETON_ROWS = 6;
const SKELETON_COLUMNS = 5;

/** The gradebook's own shape: heading and export button, then hairline rows. */
function GradebookSkeleton({ label }: { label: string }) {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label={label}>
      <div className={styles.skeletonHead}>
        <div className={styles.skeletonTitle}>
          <SkeletonLine size="lg" width={120} />
          <SkeletonLine size="xs" width={160} />
        </div>
        <SkeletonBlock width={104} height={32} />
      </div>
      <div className={styles.skeletonRows}>
        {Array.from({ length: SKELETON_ROWS + 1 }, (_, row) => (
          <div key={row} className={styles.skeletonRow}>
            {Array.from({ length: SKELETON_COLUMNS }, (_, column) => (
              <SkeletonLine key={column} size={row === 0 ? "xs" : "sm"} width={column < 2 ? "70%" : "40%"} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
