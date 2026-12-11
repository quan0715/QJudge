import React from "react";
import type { FieldPath } from "react-hook-form";
import { MarkdownInput } from "@/shared/ui/markdown";
import { AutoSaveField } from "@/features/problems/components/edit/common";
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
      <MarkdownInput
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

export const HintField: React.FC = () => (
  <FieldRow label="提示（選填）">
    <MarkdownEditorField
      label="提示（選填）"
      name="translationZh.hint"
      id="hint"
      placeholder="輸入提示…"
      rows={3}
    />
  </FieldRow>
);

const ContentSection: React.FC = () => (
  <Section title="題目內容">
    <FieldRow label="題目描述">
      <MarkdownEditorField
        label="題目描述"
        name="translationZh.description"
        id="description"
        placeholder="輸入題目描述…"
        rows={6}
      />
    </FieldRow>

    <FieldRow label="輸入說明">
      <MarkdownEditorField
        label="輸入說明"
        name="translationZh.inputDescription"
        id="input-desc"
        placeholder="輸入輸入說明…"
        rows={4}
      />
    </FieldRow>

    <FieldRow label="輸出說明">
      <MarkdownEditorField
        label="輸出說明"
        name="translationZh.outputDescription"
        id="output-desc"
        placeholder="輸入輸出說明…"
        rows={4}
      />
    </FieldRow>

  </Section>
);

export default ContentSection;
