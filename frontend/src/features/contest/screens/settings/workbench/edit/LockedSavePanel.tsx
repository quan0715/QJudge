import { useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  ExistingGradesAction,
  LockedSaveImpact,
} from "@/features/contest/components/admin/examEditor/lockedQuestionSaveImpact";
import { Button } from "@/shared/ui/kit";
import styles from "./WorkbenchEdit.module.scss";

export interface LockedSavePanelProps {
  impact: LockedSaveImpact;
  saving: boolean;
  onSave(action?: ExistingGradesAction): void;
  onCancel(): void;
}

export function LockedSavePanel({
  impact,
  saving,
  onSave,
  onCancel,
}: LockedSavePanelProps) {
  const { t } = useTranslation("contest");
  const [action, setAction] = useState<"keep" | "mark_pending">("keep");
  if (impact.kind === "no-op") return null;
  const waiting = impact.affectedCount === null;

  return (
    <section
      className={styles.lockedSave}
      aria-label={t("workbench.edit.saveChanges", "儲存變更")}
    >
      {impact.kind === "objective-regrade" && !waiting && (
        <p>
          {t(
            "workbench.edit.objectiveImpact",
            "這題已有 {{count}} 份作答，儲存後會依新規則重新批改",
            { count: impact.affectedCount ?? 0 },
          )}
        </p>
      )}
      {impact.kind === "subjective-review" && (
        <>
          {!waiting && (
            <p>
              {t(
                "workbench.edit.subjectiveImpact",
                "這題已有 {{count}} 份批改，儲存後要怎麼處理？",
                { count: impact.affectedCount ?? 0 },
              )}
            </p>
          )}
          <fieldset className={styles.radioGroup}>
            <legend className={styles.radioGroupLegend}>
              {t("workbench.edit.existingGrades", "既有批改")}
            </legend>
            <label className={styles.radioCard}>
              <input
                type="radio"
                name="existing-grades-action"
                value="keep"
                checked={action === "keep"}
                onChange={() => setAction("keep")}
              />
              <span>{t("workbench.edit.keepGrades", "保留既有批改")}</span>
            </label>
            <label className={styles.radioCard}>
              <input
                type="radio"
                name="existing-grades-action"
                value="mark_pending"
                checked={action === "mark_pending"}
                onChange={() => setAction("mark_pending")}
              />
              <span>{t("workbench.edit.markPending", "標記為待批改")}</span>
            </label>
          </fieldset>
        </>
      )}
      {waiting && <p>{t("workbench.edit.loadingImpact", "載入作答統計中…")}</p>}
      <div className={styles.saveActions}>
        <Button kind="secondary" size="sm" disabled={saving} onClick={onCancel}>
          {t("workbench.edit.cancel", "取消")}
        </Button>
        <Button
          kind="primary"
          size="sm"
          disabled={saving || waiting}
          onClick={() =>
            onSave(
              impact.kind === "objective-regrade"
                ? "regrade"
                : impact.kind === "subjective-review"
                  ? action
                  : undefined,
            )
          }
        >
          {impact.kind === "objective-regrade"
            ? t("workbench.edit.regrade", "重新批改")
            : t("workbench.edit.saveChanges", "儲存變更")}
        </Button>
      </div>
    </section>
  );
}
