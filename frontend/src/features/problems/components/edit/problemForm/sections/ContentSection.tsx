import { useTranslation } from "react-i18next";
import React from "react";
import type { FieldPath } from "react-hook-form";
import { AutoSaveField, ProblemMarkdownEditor } from "@/features/problems/components/edit/common";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { Section, FieldRow } from "@/shared/layout/SettingsPanel";

interface MarkdownEditorFieldProps {
  name: FieldPath<ProblemFormSchema>;
  id: string;
  label: string;
  placeholder: string;
  rows: number;
}

const MarkdownEditorField: React.FC<MarkdownEditorFieldProps> = ({ name, id, label, placeholder, rows }) => (
  <AutoSaveField name={name}>
    {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
      <ProblemMarkdownEditor
        id={id}
        label={label}
        hideLabel
        value={String(field.value ?? "")}
        onChange={(value) => {
          field.onChange(value);
          onAutoSaveChange(value);
        }}
        onBlur={onAutoSaveBlur}
        rows={rows}
        placeholder={placeholder}
        error={invalid ? error : undefined}
      />
    )}
  </AutoSaveField>
);

export const HintField: React.FC = () => {
  const { t } = useTranslation("problem");
  return (
    <FieldRow label={t("editor.hint")}>
      <MarkdownEditorField
        label={t("editor.hint")}
        name="translationZh.hint"
        id="hint"
        placeholder={t("editor.hintPlaceholder")}
        rows={3}
      />
    </FieldRow>
  );
};

const ContentSection: React.FC = () => {
  const { t } = useTranslation("problem");
  return (
    <Section title={t("editor.content")}>
      <FieldRow label={t("editor.description")}>
        <MarkdownEditorField
          label={t("editor.description")}
          name="translationZh.description"
          id="description"
          placeholder={t("editor.descriptionPlaceholder")}
          rows={6}
        />
      </FieldRow>

      <FieldRow label={t("editor.input")}>
        <MarkdownEditorField
          label={t("editor.input")}
          name="translationZh.inputDescription"
          id="input-desc"
          placeholder={t("editor.inputPlaceholder")}
          rows={4}
        />
      </FieldRow>

      <FieldRow label={t("editor.output")}>
        <MarkdownEditorField
          label={t("editor.output")}
          name="translationZh.outputDescription"
          id="output-desc"
          placeholder={t("editor.outputPlaceholder")}
          rows={4}
        />
      </FieldRow>

    </Section>
  );
};

export default ContentSection;
