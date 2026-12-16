import { useTranslation } from "react-i18next";
import { useEditorTheme } from "@/shared/ui/editor/useEditorTheme";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { Dropdown } from "@/shared/ui/kit";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { useLanguageSetting } from "./ExamSettings";
import styles from "./ExamSettingsPanel.module.scss";

const sizes = (values: number[]) => values.map((value) => ({ value: String(value), label: String(value) }));

/** What a student sets while answering a coding exam: the problem's language, and how the editor looks. */
export function ExamSettingsPanel() {
  const { t } = useTranslation("contest");
  const { editorFontSize, editorTabSize, updateEditorSettings } = useUserPreferences();
  const { editorTheme, setEditorTheme } = useEditorTheme();
  const language = useLanguageSetting();
  return (
    <div className={styles.settings} data-product="edu">
      {language && (
        <Dropdown
          label={t("studentWorkspace.programmingLanguage", "程式語言")}
          options={language.options.map(({ id, label }) => ({ value: id, label }))}
          value={language.value}
          onChange={language.onChange}
        />
      )}
      <Dropdown
        label={t("studentWorkspace.coding.editorTheme", "編輯器主題")}
        options={[
          { value: "light", label: t("common:theme.light", "淺色") },
          { value: "dark", label: t("common:theme.dark", "深色") },
        ]}
        value={editorTheme}
        onChange={(value) => setEditorTheme(value === "dark" ? "dark" : "light")}
      />
      <Dropdown
        label={t("studentWorkspace.fontSize", "字級")}
        options={sizes([12, 14, 16, 18, 20, 24])}
        value={String(editorFontSize)}
        onChange={(value) => updateEditorSettings({ fontSize: Number(value) })}
      />
      <Dropdown
        label={t("studentWorkspace.tabSize", "縮排")}
        options={sizes([2, 4])}
        value={String(editorTabSize)}
        onChange={(value) => updateEditorSettings({ tabSize: value === "2" ? 2 : 4 })}
      />
    </div>
  );
}
