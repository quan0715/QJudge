import { Dialog, DialogBar, DialogTitle, DialogBody, DialogClose, DialogFooter, DialogAction, DialogCancel } from "@/shared/ui/kit";
import { saveBlob } from "@/infrastructure/api/utils/download.client";
import { useState, useEffect, useCallback } from "react";
import { Dropdown } from "@/shared/ui/kit";
import { Spinner, RadioGroup, Choice } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import {
  downloadContestFile,
  getContestTranslations,
  type ContestTranslationQuestion,
  downloadExamPaperFile,
} from "@/infrastructure/api/repositories";
import { exportContestResults } from "@/infrastructure/api/repositories/contestExports.repository";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { getContestTypeModule } from "@/features/contest/modules/registry";
import type { ContestExportTarget } from "@/features/contest/modules/types";
import {
  QUESTION_LANGUAGES,
  QUESTION_LANGUAGE_NAMES,
  type QuestionLanguage,
} from "@/core/entities/questionTranslation.entity";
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
  "coding-pdf": "PDF — 學生試卷",
};

const sanitizeFilename = (name: string): string => {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim().replace(/^[\s.]+|[\s.]+$/g, "");
  return (s.length > 200 ? s.substring(0, 200) : s) || "contest";
};

const LANGUAGE_OPTIONS = [
  { id: "zh-TW", label: "中文（繁體）" },
  { id: "en", label: "English" },
];

type PaperLanguage = "original" | QuestionLanguage;

function languageOptions(questions: ContestTranslationQuestion[], instructions?: ContestTranslationQuestion) {
  const options: { value: PaperLanguage; label: string; disabled?: boolean }[] = [
    { value: "original", label: "原文" },
  ];
  for (const language of QUESTION_LANGUAGES) {
    const translatedInstructions = instructions?.versions.some((v) => v.language === language && !v.stale_fields.length);
    if (!translatedInstructions && questions.every((q) => q.source_language === language)) continue;
    const ready = questions.filter((q) => q.source_language === language ||
      (Object.keys(q.fields).length > 0 && q.versions.some(
        (v) => v.language === language && v.stale_fields.length === 0
      ))).length;
    if (!ready) continue;
    const disabled = ready !== questions.length;
    const progress = disabled ? `（${ready}/${questions.length} 題可用）` : "";
    options.push({ value: language, label: QUESTION_LANGUAGE_NAMES[language] + progress, disabled });
  }
  return options;
}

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

  const [paperLanguage, setPaperLanguage] = useState<PaperLanguage>("original");
  const [questions, setQuestions] = useState<ContestTranslationQuestion[]>([]);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [instructions, setInstructions] = useState<ContestTranslationQuestion>();
  const paperOptions = languageOptions(questions, instructions);

  useEffect(() => {
    if (!open || target !== "coding-pdf") return;
    const controller = new AbortController();
    setChecking(true);
    setQuestions([]);
    setInstructions(undefined);
    setPaperLanguage("original");
    setFailed(false);
    Promise.all([
      getContestTranslations(contestId, controller.signal),
      getContestTranslations(contestId, controller.signal, "instructions"),
    ])
      .then(([paper, guide]) => {
        if (controller.signal.aborted) return;
        setQuestions(paper.questions);
        setInstructions(guide.questions[0]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [open, target, contestId]);

  // Reset state when dialog opens
  useEffect(() => {
    if (!open) return;
    setTarget(null);
    setBusy(false);
    setIncludeAnswerArea(false);
    setLanguage("zh-TW");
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
          1,
          includeAnswerArea
        );
      } else if (target === "coding-markdown") {
        const blob = await downloadContestFile(contestId, "markdown", language);
        saveBlob(blob, `${sanitizeFilename(contest.name)}_題目.md`);
      } else {
        const translated = paperLanguage !== "original";
        const blob = translated
          ? await downloadContestFile(contestId, "pdf", paperLanguage, 1, "normal", paperLanguage)
          : await downloadContestFile(contestId, "pdf");
        const suffix = translated ? `學生試卷_${paperLanguage}.pdf` : "學生試卷.pdf";
        saveBlob(blob, `${sanitizeFilename(contest.name)}_${suffix}`);
      }
      onClose();
    } catch (error) {
      if (target !== "coding-pdf" || paperLanguage === "original") throw error;
      setFailed(true);
      setQuestions([]);
      setPaperLanguage("original");
    } finally {
      setBusy(false);
    }
  }, [
    target,
    contestId,
    language,
    paperLanguage,
    contest.name,
    onClose,
    availableTargets,
    includeAnswerArea,
  ]);

  const isExamPaperTarget =
    target === "exam-question" || target === "exam-answer";
  const hasSelectedTarget = target !== null;
  const exporting = busy;

  return (
    <Dialog open={open} onClose={() => { if (!exporting) onClose(); }} size="md">
      <DialogBar><DialogTitle>匯出檔案</DialogTitle><DialogClose disabled={exporting} label={t("common:button.close", "關閉")} /></DialogBar>
      <DialogBody className={s.modalBody}>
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

        {target === "coding-pdf" && checking && (
          <p role="status">正在確認可用的試卷語言…</p>
        )}
        {target === "coding-pdf" && paperOptions.length > 1 && (
          <RadioGroup<PaperLanguage>
            name="paper-language"
            label="試卷語言"
            value={paperLanguage}
            onChange={setPaperLanguage}
            disabled={exporting}
            options={paperOptions}
          />
        )}
        {target === "coding-pdf" && failed && (
          <p role="alert">暫時無法使用譯文。請重新開啟匯出視窗確認翻譯狀態，或下載原文。</p>
        )}
        {(isExamPaperTarget || target === "coding-markdown") && (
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

            {/* Coding test Markdown options */}
            {target === "coding-markdown" && (
              <div className={s.settingsStack}>
                <Dropdown
                  label={t("download.language")}
                  placeholder={t("download.selectLanguage")}
                  options={LANGUAGE_OPTIONS.map(({ id, label }) => ({ value: id, label }))}
                  value={language}
                  onChange={setLanguage}
                  disabled={exporting}
                />
              </div>
            )}
          </div>
        )}

        {exporting && (
          <div className={s.loadingArea} aria-live="polite">
            <Spinner label={getExportLoadingDescription(target ?? "coding-pdf")} />
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={onClose} disabled={exporting}>
          取消
        </DialogCancel>
        <DialogAction
          loading={exporting}
          disabled={exporting || !hasSelectedTarget}
          onClick={handleExport}
        >
          {exporting ? "匯出中..." : "匯出"}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
}
