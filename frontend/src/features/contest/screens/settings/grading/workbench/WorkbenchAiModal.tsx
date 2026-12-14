import { useEffect, useState } from "react";
import { Dropdown } from "@carbon/react";
import { Dialog, DialogAction, DialogBar, DialogBody, DialogCancel, DialogClose, DialogFooter, DialogTitle, Notice, RadioGroup } from "@/shared/ui/kit";
import { useCopilotModels, type CopilotModel } from "@copilot";
import { useTranslation } from "react-i18next";
import styles from "./GradingWorkbench.module.scss";

export type AiMode = "grade" | "suggest";
export type AiRange = "ungraded" | "all";

interface WorkbenchAiModalProps {
  open: boolean;
  scope: "exam" | "question";
  title: string;
  examSummary?: { questions: number; answers: number };
  ungradedCount: number;
  /** Answers a full regrade would touch: everything except manual grades. */
  regradeCount: number;
  /** False for question groups: suggestions grade one question at a time. */
  suggestAvailable: boolean;
  /** A batch grading session exists that this run could reuse. */
  hasSession?: boolean;
  onClose(): void;
  onConfirm(choice: { mode: AiMode; range: AiRange; modelId?: string; newSession: boolean }): Promise<void>;
}

export function WorkbenchAiModal({
  open,
  scope,
  title,
  examSummary,
  ungradedCount,
  regradeCount,
  suggestAvailable,
  hasSession = false,
  onClose,
  onConfirm,
}: WorkbenchAiModalProps) {
  const { t } = useTranslation("contest");
  const { models, selectedModelId } = useCopilotModels();
  const [mode, setMode] = useState<AiMode>("grade");
  const [range, setRange] = useState<AiRange>(ungradedCount > 0 ? "ungraded" : "all");
  const [modelId, setModelId] = useState<string | null>(null);
  const [newSession, setNewSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!open) return;
    setMode("grade");
    setRange(ungradedCount > 0 ? "ungraded" : "all");
    setNewSession(false);
    setError(undefined);
  }, [open, ungradedCount]);
  const effectiveModelId = modelId ?? selectedModelId ?? models[0]?.id ?? undefined;
  const question = scope === "question";
  // Suggestions always open their own session; a full regrade must revert the current session's writes.
  const sessionChoice = hasSession && (!question || (mode === "grade" && range === "ungraded"));
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm({
        mode: question ? mode : "grade",
        range: question ? range : "ungraded",
        modelId: effectiveModelId,
        newSession: sessionChoice && newSession,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const nothingToDo = question ? (range === "ungraded" ? ungradedCount : regradeCount) === 0 : !examSummary?.answers;
  return (
    <Dialog open={open} size="sm" onClose={onClose}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("workbench.cancel", "取消")} />
      </DialogBar>
      <DialogBody className={styles.aiModalBody}>
        {!question && examSummary && (
          <p>
            {t("workbench.examSummary", "批改 {{questions}} 題、共 {{answers}} 份未評分的作答，分數直接寫入成績。", {
              questions: examSummary.questions,
              answers: examSummary.answers,
            })}
          </p>
        )}
        {question && (
          <>
            <RadioGroup<AiMode>
              name="workbench-ai-mode"
              label={t("workbench.mode", "方式")}
              value={mode}
              onChange={setMode}
              options={[
                {
                  id: "workbench-ai-grade",
                  value: "grade",
                  label: t("workbench.modeGrade", "批改：直接寫入成績"),
                },
                ...(suggestAvailable
                  ? [
                      {
                        id: "workbench-ai-suggest",
                        value: "suggest" as const,
                        label: t("workbench.modeSuggest", "建議：審查採用後才寫入"),
                      },
                    ]
                  : []),
              ]}
            />
            <RadioGroup<AiRange>
              name="workbench-ai-range"
              label={t("workbench.range", "範圍")}
              value={range}
              onChange={setRange}
              options={[
                {
                  id: "workbench-ai-ungraded",
                  value: "ungraded",
                  label: t("workbench.rangeUngraded", "只批未評分的 {{count}} 份", {
                    count: ungradedCount,
                  }),
                  disabled: ungradedCount === 0,
                },
                {
                  id: "workbench-ai-all",
                  value: "all",
                  label: t("workbench.rangeAll", "全部重改 {{count}} 份，人工調整的不動", {
                    count: regradeCount,
                  }),
                },
              ]}
            />
          </>
        )}
        {sessionChoice && (
          <RadioGroup
            name="workbench-ai-session"
            label={t("workbench.session", "Session")}
            value={newSession ? "new" : "reuse"}
            onChange={(value) => setNewSession(value === "new")}
            options={[
              {
                id: "workbench-ai-session-reuse",
                value: "reuse",
                label: t("workbench.sessionReuse", "沿用目前的批改 session"),
              },
              {
                id: "workbench-ai-session-new",
                value: "new",
                label: t("workbench.sessionNew", "開新的 session"),
              },
            ]}
          />
        )}
        {models.length > 0 && (
          <Dropdown<CopilotModel>
            id="workbench-ai-model"
            titleText={t("workbench.model", "批改模型")}
            label={t("workbench.model", "批改模型")}
            items={[...models]}
            itemToString={(item) => item?.displayName ?? ""}
            selectedItem={models.find((model) => model.id === effectiveModelId)}
            onChange={({ selectedItem }) => setModelId(selectedItem?.id ?? null)}
          />
        )}
        {error && <Notice tone="danger" title={error} />}
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose}>{t("workbench.cancel", "取消")}</DialogCancel>
        <DialogAction disabled={busy || nothingToDo} onClick={() => void submit()}>{t("workbench.start", "開始")}</DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
