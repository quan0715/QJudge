import { useState, type ReactNode } from "react";
import { type LanguageSetting, Current, Register } from "./ExamSettings";

/**
 * Bridges the exam settings panel, which lives in the right rail, and the editor, which lives in the answer
 * card: the language belongs to the problem's solver, so the solver registers it here and the panel reads it.
 */
export function ExamSettingsProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LanguageSetting | null>(null);
  return (
    <Register.Provider value={setLanguage}>
      <Current.Provider value={language}>{children}</Current.Provider>
    </Register.Provider>
  );
}
