import React from "react";
import type { FieldPath } from "react-hook-form";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import ClickToEditMarkdown from "@/features/contest/components/questionWorkbench/ClickToEditMarkdown";
import { AutoSaveField } from "@/features/problems/components/edit/common";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import styles from "./CodingCompose.module.scss";

type MarkdownPath = Extract<
  FieldPath<ProblemFormSchema>,
  | "translationZh.description"
  | "translationZh.inputDescription"
  | "translationZh.outputDescription"
  | "translationZh.hint"
>;

function MarkdownSection({ name, label, placeholder }: { name: MarkdownPath; label: string; placeholder: string }) {
  return (
    <section className={styles.contentSection} aria-label={label}>
      <h2 className={styles.contentHeading}>{label}</h2>
      <AutoSaveField name={name}>
        {({ field, invalid, error, onAutoSaveChange }) => (
          <ClickToEditMarkdown
            id={`coding-${name}`}
            labelText={label}
            placeholder={placeholder}
            value={String(field.value ?? "")}
            invalid={invalid}
            invalidText={error}
            onChange={(value) => {
              field.onChange(value);
              onAutoSaveChange(value);
            }}
          />
        )}
      </AutoSaveField>
    </section>
  );
}

/** The coding problem as students read it; each part opens for editing on click. */
const CodingContentTab: React.FC = () => {
  const { t } = useTranslation("contest");
  const { control } = useFormContext<ProblemFormSchema>();
  const testCases = useWatch({ control, name: "testCases" }) ?? [];
  const samples = testCases.filter((testCase) => testCase.isSample);

  return (
    <div className={styles.contentTab}>
      <AutoSaveField name="title">
        {({ field, invalid, error, onAutoSaveChange, onAutoSaveBlur }) => (
          <div>
            <input
              className={styles.titleInput}
              aria-label={t("examEditor.problemTitle", "題目標題")}
              placeholder={t("examEditor.codingProblemUntitled", "未定標題的程式題")}
              aria-invalid={invalid || undefined}
              value={String(field.value ?? "")}
              onChange={(event) => {
                field.onChange(event);
                onAutoSaveChange(event.target.value);
              }}
              onBlur={() => {
                field.onBlur();
                onAutoSaveBlur();
              }}
            />
            {invalid && <p className={styles.fieldError}>{error}</p>}
          </div>
        )}
      </AutoSaveField>
      <MarkdownSection
        name="translationZh.description"
        label={t("examEditor.problemDescription", "題目描述")}
        placeholder={t("examEditor.problemDescriptionPlaceholder", "點此撰寫題目描述…")}
      />
      <MarkdownSection
        name="translationZh.inputDescription"
        label={t("examEditor.inputDescription", "輸入說明")}
        placeholder={t("examEditor.inputDescriptionPlaceholder", "點此撰寫輸入說明…")}
      />
      <MarkdownSection
        name="translationZh.outputDescription"
        label={t("examEditor.outputDescription", "輸出說明")}
        placeholder={t("examEditor.outputDescriptionPlaceholder", "點此撰寫輸出說明…")}
      />
      {samples.length > 0 && (
        <section className={styles.contentSection} aria-label={t("examEditor.samples", "範例")}>
          <h2 className={styles.contentHeading}>{t("examEditor.samples", "範例")}</h2>
          {samples.map((sample, index) => (
            <div key={index} className={styles.sample}>
              <div>
                <span className={styles.sampleLabel}>
                  {t("examEditor.sampleInput", "範例輸入 {{n}}", { n: String(index + 1) })}
                </span>
                <pre className={styles.samplePre}>{sample.input}</pre>
              </div>
              <div>
                <span className={styles.sampleLabel}>
                  {t("examEditor.sampleOutput", "範例輸出 {{n}}", { n: String(index + 1) })}
                </span>
                <pre className={styles.samplePre}>{sample.output}</pre>
              </div>
            </div>
          ))}
        </section>
      )}
      <MarkdownSection
        name="translationZh.hint"
        label={t("examEditor.hint", "提示")}
        placeholder={t("examEditor.hintPlaceholder", "選填：點此撰寫提示…")}
      />
    </div>
  );
};

export default CodingContentTab;
