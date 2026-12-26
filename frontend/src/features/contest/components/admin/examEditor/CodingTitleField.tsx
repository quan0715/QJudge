import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { AutoSaveField } from "@/features/problems/components/edit/common";
import { QuestionTitleInput } from "@/features/contest/components/questionWorkbench/QuestionTitleInput";
import styles from "./CodingCompose.module.scss";

/** The coding problem's title, autosaved from the editor header. */
const CodingTitleField: React.FC = () => {
  const edited = useRef(false);
  const { t } = useTranslation("contest");
  return (
    <AutoSaveField name="title" className={styles.titleField}>
      {({ field, invalid, error, onAutoSaveChange, onAutoSaveBlur }) => (
        <QuestionTitleInput
          label={t("examEditor.problemTitle", "題目標題")}
          placeholder={t("examEditor.codingProblemUntitled", "未定標題的程式題")}
          invalid={invalid}
          error={typeof error === "string" ? error : undefined}
          value={String(field.value ?? "")}
          onChange={(value) => {
            edited.current = true;
            field.onChange(value);
            onAutoSaveChange(value);
          }}
          onBlur={() => {
            field.onBlur();
            if (edited.current) onAutoSaveBlur();
            edited.current = false;
          }}
        />
      )}
    </AutoSaveField>
  );
};

export default CodingTitleField;
