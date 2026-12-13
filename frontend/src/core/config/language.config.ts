
export type LanguageConfigEntry = {
  field: string;
  label: string;
};

export const LANGUAGE_CONFIG = {
  cpp: {
    field: "cpp",
    label: "C++",
  },
  python: {
    field: "python",
    label: "Python",
  },
  java: {
    field: "java",
    label: "Java",
  },
  c: {
    field: "c",
    label: "C",
  },
} as const;

export type LanguageKey = keyof typeof LANGUAGE_CONFIG;

export function getLanguageConfig(
  language: LanguageKey | string
): LanguageConfigEntry {
  return LANGUAGE_CONFIG[language as LanguageKey] || {
    field: language,
    label: language,
  };
}
