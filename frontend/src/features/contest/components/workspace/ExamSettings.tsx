import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** The programming language of the problem on screen: where it is now, what it can be, and how to change it. */
export type LanguageSetting = {
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  onChange: (id: string) => void;
};

const Current = createContext<LanguageSetting | null>(null);
const Register = createContext<(setting: LanguageSetting | null) => void>(() => {});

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

/** Offers the problem's language to the settings panel for as long as the caller is on screen. */
export function useRegisterLanguage(setting: LanguageSetting) {
  const register = useContext(Register);
  const change = useRef(setting.onChange);
  useEffect(() => {
    change.current = setting.onChange;
  });
  const { value, options } = setting;
  const stable = useMemo(() => ({ value, options, onChange: (id: string) => change.current(id) }), [value, options]);
  useEffect(() => {
    register(stable);
    return () => register(null);
  }, [register, stable]);
}

export function useLanguageSetting() {
  return useContext(Current);
}
