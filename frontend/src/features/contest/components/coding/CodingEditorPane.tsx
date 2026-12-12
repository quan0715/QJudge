import { QJudgeEditor } from "@/shared/ui/editor/QJudgeEditor";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import type { useProblemSolver } from "@/features/problems/hooks/useProblemSolver";
import { useRegisterLanguage } from "../workspace/ExamSettings";
import styles from "./CodingAnswerCard.module.scss";

/** Just the editor: the language and the editor's look are set from the exam settings panel in the right rail. */
export function CodingEditorPane({ solver }: { solver: ReturnType<typeof useProblemSolver> }) {
  const { editorFontSize, editorTabSize } = useUserPreferences();
  useRegisterLanguage({ value: solver.language, options: solver.languageOptions, onChange: solver.setLanguage });
  return (
    <div className={styles.editor}>
      <QJudgeEditor
        value={solver.code}
        language={solver.language}
        onChange={(value) => solver.setCode(value ?? "")}
        options={{ fontSize: editorFontSize, tabSize: editorTabSize }}
      />
    </div>
  );
}
