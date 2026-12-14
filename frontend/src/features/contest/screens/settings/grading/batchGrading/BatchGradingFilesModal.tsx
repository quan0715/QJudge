import { useState } from "react";
import { CodeSnippet, InlineLoading, InlineNotification } from "@carbon/react";
import { Dialog, DialogBar, DialogBody, DialogClose, DialogTitle, Tabs } from "@/shared/ui/kit";
import { MarkdownRenderer } from "@/shared/ui/markdown";
import { useTranslation } from "react-i18next";
import type { BatchQuestionFiles } from "./batchGradingApi";
import type { BatchQuestionState } from "./batchGradingModel";

/** Preserve free-form saved criteria, including Markdown text, without inventing a schema. */
function rubricMarkdown(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => `- ${rubricMarkdown(item).replace(/\n/g, "\n  ")}`).join("\n");
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).map(([key, item]) =>
      `- **${key.replace(/([\\`*_{}[\]()#+.!|<>])/g, "\\$1")}**:\n  ${rubricMarkdown(item).replace(/\n/g, "\n  ")}`,
    ).join("\n");
  }
  return value == null ? "" : String(value);
}

interface BatchGradingFilesModalProps {
  open: boolean;
  state: BatchQuestionState;
  /** Undefined while loading. */
  files?: BatchQuestionFiles;
  error?: string;
  onClose(): void;
}

/** Read-only view of the rubric and draft grades the AI saved for one question's unit. */
export function BatchGradingFilesModal({ open, state, files, error, onClose }: BatchGradingFilesModalProps) {
  const { t } = useTranslation("contest");
  const [tab, setTab] = useState<"rubric" | "grades">("rubric");
  const title = t("grading.batch.filesTitle", { label: state.label });
  const json = (value: unknown) =>
    value ? <CodeSnippet type="multi">{JSON.stringify(value, null, 2)}</CodeSnippet> : <p>{t("grading.batch.filesMissing")}</p>;

  return (
    <Dialog open={open} size="lg" onClose={onClose}>
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("common.close", "關閉")} />
      </DialogBar>
      <DialogBody>
        {error && <InlineNotification kind="error" lowContrast hideCloseButton title={error} />}
        {files === undefined && !error && <InlineLoading description={t("grading.batch.filesLoading")} />}
        {files !== undefined && (
          <Tabs<"rubric" | "grades"> variant="underline" size="sm" label={title} current={tab} onSelect={setTab} tabs={[
            { key: "rubric", label: t("grading.batch.filesRubric") },
            { key: "grades", label: t("grading.batch.filesGrades") },
          ]}>
            {tab === "rubric"
              ? (files?.rubric
                ? <MarkdownRenderer allowRawHtml={false}>{rubricMarkdown(files.rubric)}</MarkdownRenderer>
                : <p>{t("grading.batch.filesMissing")}</p>)
              : json(files?.grades?.length ? files.grades : null)}
          </Tabs>
        )}
      </DialogBody>
    </Dialog>
  );
}
