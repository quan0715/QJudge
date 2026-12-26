import { createContext, useContext, useEffect, useMemo, useRef } from "react";

/** The programming language of the problem on screen: where it is now, what it can be, and how to change it. */
export type LanguageSetting = {
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  onChange: (id: string) => void;
};

export const Current = createContext<LanguageSetting | null>(null);
export const Register = createContext<(setting: LanguageSetting | null) => void>(() => {});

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
