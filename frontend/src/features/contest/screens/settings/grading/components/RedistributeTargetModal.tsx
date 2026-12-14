/**
 * RedistributeTargetModal — modal for selecting target questions when
 * setting a question to "配分重分配" (redistribute) policy.
 */
import { useState, useCallback, useMemo } from "react";
import { Checkbox, InlineNotification, Tag } from "@carbon/react";
import { Button, Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter, DialogTitle } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { formatScore } from "@/features/contest/utils/scoreFormat";

interface TargetQuestion {
  id: string;
  order: number;
  questionLabel?: string;
  prompt: string;
  score: number;
  questionType?: string;
}

interface RedistributeTargetModalProps {
  open: boolean;
  questionIndex: number;
  questionLabel?: string;
  availableTargets: TargetQuestion[];
  onClose: () => void;
  onConfirm: (targetIds: string[]) => void;
  submitting?: boolean;
  /** Pre-selected target IDs when re-opening for adjustment. Empty array = distribute to all. */
  initialSelectedIds?: string[];
}

const TYPE_LABELS: Record<string, string> = {
  single_choice: "單選",
  multiple_choice: "多選",
  true_false: "是非",
  short_answer: "簡答",
  essay: "申論",
};

export default function RedistributeTargetModal({
  open,
  questionIndex,
  questionLabel,
  availableTargets,
  onClose,
  onConfirm,
  submitting = false,
  initialSelectedIds,
}: RedistributeTargetModalProps) {
  const { t } = useTranslation("contest");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedIds ?? []),
  );
  const [distributeToAll, setDistributeToAll] = useState(
    () => !initialSelectedIds || initialSelectedIds.length === 0,
  );
  const [typeFilter, setTypeFilter] = useState<string | null>(null);

  // Available question types for filter badges
  const availableTypes = useMemo(() => {
    const types = new Set(availableTargets.map((q) => q.questionType ?? "unknown"));
    return Array.from(types).filter((t) => t !== "unknown");
  }, [availableTargets]);

  // Filtered targets based on type filter
  const filteredTargets = useMemo(() => {
    if (!typeFilter) return availableTargets;
    return availableTargets.filter((q) => q.questionType === typeFilter);
  }, [availableTargets, typeFilter]);

  const handleToggle = useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const q of filteredTargets) next.add(q.id);
      return next;
    });
  }, [filteredTargets]);

  const handleDeselectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const q of filteredTargets) next.delete(q.id);
      return next;
    });
  }, [filteredTargets]);

  const handleConfirm = useCallback(() => {
    const targets = distributeToAll ? [] : Array.from(selectedIds);
    onConfirm(targets);
  }, [distributeToAll, selectedIds, onConfirm]);

  const handleClose = useCallback(() => {
    setSelectedIds(new Set());
    setDistributeToAll(true);
    setTypeFilter(null);
    onClose();
  }, [onClose]);

  const canSubmit = distributeToAll || selectedIds.size > 0;
  const allFilteredSelected = filteredTargets.length > 0 && filteredTargets.every((q) => selectedIds.has(q.id));

  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogBar>
        <DialogTitle>
          {t("grading.scorePolicy.redistributeTitle", {
            index: questionLabel ?? questionIndex,
            defaultValue: "{{index}}. — 配分重分配",
          })}
        </DialogTitle>
        <DialogClose label={t("common.cancel", "取消")} />
      </DialogBar>
      <DialogBody>
      <div style={{ display: "grid", gap: "var(--qj-space-3)" }}>
        <p style={{ margin: 0, fontSize: "14px" }}>
          {t("grading.scorePolicy.redistributeDesc", {
            defaultValue:
              "此題的分數將按比例分配到目標題目上。得分較高的學生將獲得更多加分。",
          })}
        </p>

        <InlineNotification
          kind="info"
          lowContrast
          hideCloseButton
          title={t("grading.scorePolicy.redistributeNoteTitle", "分數如何重分配")}
          subtitle={t("grading.scorePolicy.redistributeNote", {
            defaultValue: "此題不再計分，分數按目標題目原始配分比例重新分配。學生在目標題目的得分會等比放大。可隨時「恢復正常計分」撤銷。",
          })}
        />

        <InlineNotification
          kind="warning"
          lowContrast
          hideCloseButton
          title={t("grading.scorePolicy.redistributeStackWarningTitle", "重複目標提醒")}
          subtitle={t("grading.scorePolicy.redistributeStackWarning", {
            defaultValue: "若多題同時重分配到相同目標，分數會疊加累計。",
          })}
        />

        <Checkbox
          id={`redistribute-all-${questionIndex}`}
          labelText={t("grading.scorePolicy.redistributeToAll", {
            defaultValue: "分配到所有正常計分題目（等比例）",
          })}
          checked={distributeToAll}
          onChange={(_, { checked }) => setDistributeToAll(checked)}
        />

        {!distributeToAll && (
          <div style={{ marginTop: "0.75rem", paddingLeft: "1rem" }}>
            <p style={{ fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--cds-text-secondary)" }}>
              {t("grading.scorePolicy.selectTargets", {
                defaultValue: "選擇要接收分數的題目：",
              })}
            </p>

            {/* Type filter badges */}
            {availableTypes.length > 1 && (
              <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
                <Tag
                  type={typeFilter === null ? "blue" : "cool-gray"}
                  size="sm"
                  onClick={() => setTypeFilter(null)}
                  style={{ cursor: "pointer" }}
                >
                  {t("grading.scorePolicy.allTypes", "全部")}
                </Tag>
                {availableTypes.map((type) => (
                  <Tag
                    key={type}
                    type={typeFilter === type ? "blue" : "cool-gray"}
                    size="sm"
                    onClick={() => setTypeFilter(type === typeFilter ? null : type)}
                    style={{ cursor: "pointer" }}
                  >
                    {t(`grading.scorePolicy.typeShort.${type}`, TYPE_LABELS[type] ?? type)}
                  </Tag>
                ))}
              </div>
            )}

            {/* Select all / deselect all */}
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem" }}>
              <Button
                kind="ghost"
                size="sm"
                onClick={handleSelectAll}
                disabled={allFilteredSelected}
              >
                {typeFilter
                  ? t("grading.scorePolicy.selectAllOfType", "全選{{type}}", { type: t(`grading.scorePolicy.typeShort.${typeFilter}`, TYPE_LABELS[typeFilter] ?? typeFilter) })
                  : t("grading.scorePolicy.selectAll", "全選")}
              </Button>
              <Button
                kind="ghost"
                size="sm"
                onClick={handleDeselectAll}
              >
                {t("grading.scorePolicy.deselectAll", "取消全選")}
              </Button>
              {selectedIds.size > 0 && (
                <span style={{ fontSize: "0.75rem", color: "var(--cds-text-secondary)", alignSelf: "center" }}>
                  {t("grading.scorePolicy.selectedCount", "已選 {{count}} 題", { count: selectedIds.size })}
                </span>
              )}
            </div>

            {/* Question checkboxes */}
            <div style={{ maxHeight: "300px", overflowY: "auto" }}>
              {filteredTargets.map((q) => (
                <Checkbox
                  key={q.id}
                  id={`target-${questionIndex}-${q.id}`}
                  labelText={`${q.questionLabel ?? q.order + 1}. (${t("grading.scorePolicy.pointsShort", "{{score}}分", { score: formatScore(q.score) })}) — ${q.prompt?.slice(0, 40) || "..."}`}
                  checked={selectedIds.has(q.id)}
                  onChange={(_, { checked }) => handleToggle(q.id, checked)}
                  style={{ marginBottom: "0.25rem" }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={handleClose}>{t("common.cancel", "取消")}</DialogCancel>
        <DialogAction disabled={submitting || !canSubmit} onClick={() => void handleConfirm()}>{t("common.confirm", "確認")}</DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
