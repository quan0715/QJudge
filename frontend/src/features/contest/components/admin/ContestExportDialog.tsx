import { saveBlob } from "@/infrastructure/api/utils/download.client";
import { useState, useEffect, useCallback } from "react";
import { ComposedModal, ModalHeader, ModalBody, ModalFooter, Dropdown, Button } from "@carbon/react";
import { Spinner, RadioGroup, Choice } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import {
  downloadContestFile,
  downloadExamPaperFile,
} from "@/infrastructure/api/repositories";
import { exportContestResults } from "@/infrastructure/api/repositories/contestExports.repository";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import type { ContestExportTarget } from "@/features/contest/modules/types";
import s from "./ContestExportDialog.module.scss";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type ExportTarget = ContestExportTarget;

interface ContestExportDialogProps {
  open: boolean;
  onClose: () => void;
  contest: ContestDetail;
  contestId: string;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const EXPORT_LABELS: Record<ExportTarget, string> = {
  "exam-question": "題目卷 — 僅包含題目與選項",
  "exam-answer": "答案卷 — 包含題目、選項與正確答案",
  "coding-markdown": "Markdown — 題目匯出為 Markdown 檔案",
  "results-csv": "成績總表（CSV） — 匯出所有考生的成績紀錄",
  "coding-pdf": "PDF — 題目匯出為 PDF 檔案",
};

const sanitizeFilename = (name: string): string => {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().replace(/^[\s.]+|[\s.]+$/g, "");
  return (s.length > 200 ? s.substring(0, 200) : s) || "contest";
};

const SCALE_OPTIONS = [
  { id: 0.5, label: "50%" },
  { id: 0.75, label: "75%" },
  { id: 1.0, label: "100%" },
  { id: 1.25, label: "125%" },
  { id: 1.5, label: "150%" },
  { id: 2.0, label: "200%" },
];

const LANGUAGE_OPTIONS = [
  { id: "zh-TW", label: "中文（繁體）" },
  { id: "en", label: "English" },
];

const LAYOUT_OPTIONS = [
  { id: "normal" as const, label: "一般" },
  { id: "compact" as const, label: "緊湊" },
];

const getExportLoadingDescription = (target: ExportTarget): string => {
  switch (target) {
    case "exam-question":
      return "正在產生題目卷 PDF...";
    case "exam-answer":
      return "正在產生答案卷 PDF...";
    case "coding-pdf":
      return "正在產生 PDF...";
    case "coding-markdown":
      return "正在匯出 Markdown...";
    case "results-csv":
      return "正在匯出成績 CSV...";
    default:
      return "正在匯出...";
  }
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function ContestExportDialog({
  open,
  onClose,
  contest,
  contestId,
}: ContestExportDialogProps) {
  const { t } = useTranslation("contest");
  const contestModule = getContestTypeModule(contest.contestType);
  const availableTargets = contestModule.admin.getExportTargets(contest);

  // --- Shared state ---
  const [target, setTarget] = useState<ExportTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [includeAnswerArea, setIncludeAnswerArea] = useState(false);

  // --- Coding-specific ---
  const [language, setLanguage] = useState("zh-TW");
  const [scale, setScale] = useState(1.0);
  const [layout, setLayout] = useState<"normal" | "compact">("normal");

  // Reset state when dialog opens
  useEffect(() => {
    if (!open) return;
    setTarget(null);
    setBusy(false);
    setIncludeAnswerArea(false);
    setLanguage("zh-TW");
    setScale(1.0);
    setLayout("normal");
  }, [open]);

  // --- Export handler ---
  const handleExport = useCallback(async () => {
    if (!target) return;
    if (!availableTargets.includes(target)) return;
    setBusy(true);
    try {
      if (target === "results-csv") {
        await exportContestResults(contestId);
      } else if (target === "exam-question" || target === "exam-answer") {
        await downloadExamPaperFile(
          contestId,
          target === "exam-answer" ? "answer" : "question",
          language,
          scale,
          includeAnswerArea
        );
      } else {
        const format = target === "coding-pdf" ? "pdf" as const : "markdown" as const;
        const blob = await downloadContestFile(contestId, format, language, scale, layout);
        const ext = format === "pdf" ? "pdf" : "md";
        const safeName = sanitizeFilename(contest.name);
        saveBlob(blob, `${safeName}_題目.${ext}`);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }, [
    target,
    contestId,
    language,
    scale,
    layout,
    contest.name,
    onClose,
    availableTargets,
    includeAnswerArea,
  ]);

  const isExamTarget = target?.startsWith("exam-") ?? false;
  const isExamPaperTarget =
    target === "exam-question" || target === "exam-answer";
  const isCodingPdf = target === "coding-pdf";
  const hasSelectedTarget = target !== null;
  const exporting = busy;

  return (
    <ComposedModal open={open} onClose={onClose} size="md">
      <ModalHeader title="匯出檔案" />
      <ModalBody className={s.modalBody}>
        {/* Target selection */}
        <div className={s.fieldGroup}>
          <RadioGroup<ExportTarget>
            name="export-target"
            label={t("download.exportType")}
            disabled={exporting}
            description={t("download.selectExportType")}
            value={target}
            onChange={setTarget}
            options={availableTargets.map((value) => ({
              id: `export-${value}`,
              value,
              label: EXPORT_LABELS[value],
            }))}
          />
        </div>

        {hasSelectedTarget && target !== "results-csv" && (
          <div className={s.section}>
            <p className={s.sectionTitle}>{t("download.settings")}</p>
            {/* Paper exam options */}
            {isExamPaperTarget && (
              <div className={s.settingsStack}>
                <div className={s.fieldGroup}>
                  <RadioGroup
                    name="export-language-exam"
                    label={t("download.language")}
                    disabled={exporting}
                    value={language}
                    onChange={setLanguage}
                    options={LANGUAGE_OPTIONS.map(({ id, label }) => ({
                      id: `export-language-${id}`,
                      value: id,
                      label,
                    }))}
                  />
                </div>
                {target === "exam-question" && (
                  <div className={s.checkboxBlock}>
                    <Choice
                      type="checkbox"
                      id="include-answer-area"
                      checked={includeAnswerArea}
                      disabled={exporting}
                      onChange={(event) => setIncludeAnswerArea(event.target.checked)}
                    >
                      {t("download.includeAnswerArea")}
                    </Choice>
                  </div>
                )}
              </div>
            )}

            {/* Coding test PDF/Markdown options */}
            {!isExamTarget && (
              <div className={s.settingsStack}>
                <Dropdown
                  id="export-language"
                  titleText={t("download.language")}
                  label={t("download.selectLanguage")}
                  items={LANGUAGE_OPTIONS}
                  itemToString={(item) => item?.label ?? ""}
                  selectedItem={LANGUAGE_OPTIONS.find((l) => l.id === language)}
                  onChange={({ selectedItem }) => { if (selectedItem) setLanguage(selectedItem.id); }}
                  disabled={exporting}
                />

                {isCodingPdf && (
                  <>
                    <Dropdown
                      id="export-scale"
                      titleText={t("download.scale")}
                      label={t("download.selectScale")}
                      items={SCALE_OPTIONS}
                      itemToString={(item) => item?.label ?? ""}
                      selectedItem={SCALE_OPTIONS.find((s) => s.id === scale)}
                      onChange={({ selectedItem }) => { if (selectedItem) setScale(selectedItem.id); }}
                      disabled={exporting}
                    />
                    <Dropdown
                      id="export-layout"
                      titleText={t("download.layout")}
                      label={t("download.selectLayout")}
                      items={LAYOUT_OPTIONS}
                      itemToString={(item) => item?.label ?? ""}
                      selectedItem={LAYOUT_OPTIONS.find((l) => l.id === layout)}
                      onChange={({ selectedItem }) => { if (selectedItem) setLayout(selectedItem.id); }}
                      disabled={exporting}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {exporting && (
          <div className={s.loadingArea} aria-live="polite">
            <Spinner label={getExportLoadingDescription(target ?? "coding-pdf")} />
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={onClose} disabled={exporting}>
          取消
        </Button>
        <Button
          kind="primary"
          disabled={exporting || !hasSelectedTarget}
          onClick={handleExport}
        >
          {exporting ? "匯出中..." : "匯出"}
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
