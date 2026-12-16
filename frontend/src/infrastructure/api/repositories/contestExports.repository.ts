import type { QuestionLanguage } from "@/core/entities/questionTranslation.entity";
import { requestDownload, saveBlob, saveReport, setPdfScale } from "../utils/download.client";

export const exportContestResults = async (
  contestId: string
): Promise<void> => {
  const response = await requestDownload(`/api/v1/contests/${contestId}/export_results/`, "csv");
  saveBlob(await response.blob(), `contest_${contestId}_results.csv`);
};

export const downloadContestFile = async (
  contestId: string,
  format: "pdf" | "markdown" = "markdown",
  language: string = "zh-TW",
  scale: number = 1.0,
  layout: "normal" | "compact" = "normal",
  questionLanguage?: QuestionLanguage
): Promise<Blob> => {
  const params = new URLSearchParams({ file_format: format, language });
  if (format === "pdf") {
    if (questionLanguage) params.set("question_language", questionLanguage);
    setPdfScale(params, scale);
    if (layout !== "normal") params.append("layout", layout);
  }

  const response = await requestDownload(`/api/v1/contests/${contestId}/download/?${params}`, "document");
  return response.blob();
};

export const downloadMyReport = async (
  contestId: string,
  language: string = "zh-TW",
  scale: number = 1.0
): Promise<void> => {
  await saveReport(
    `/api/v1/contests/${contestId}/my_report/`,
    new URLSearchParams({ language }),
    scale,
    `my_report_${contestId}.pdf`,
    "document",
  );
};

export const downloadExamPaperFile = async (
  contestId: string,
  mode: "question" | "answer",
  language: string = "zh-TW",
  scale: number = 1.0,
  includeAnswerArea: boolean = false
): Promise<void> => {
  await saveReport(
    `/api/v1/contests/${contestId}/exam-questions/export-paper/`,
    new URLSearchParams({ mode, language, include_answer_area: includeAnswerArea.toString() }),
    scale,
    `exam_${contestId}_${mode}.pdf`,
    "document",
  );
};
