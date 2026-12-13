import i18n from "i18next";

// ============================================================================
// Date Formatting
// ============================================================================

export interface FormatDateOptions {
  /** Include year in output (default: true) */
  includeYear?: boolean;
  /** Include seconds in output (default: true) */
  includeSeconds?: boolean;
}

/**
 * Format a date string in the active UI language (zh-TW before i18n starts)
 * @param dateString The ISO date string to format
 * @param options Formatting options
 * @returns Formatted date string
 */
const formatDate = (
  dateString: string,
  options: FormatDateOptions = {}
): string => {
  const { includeYear = true, includeSeconds = true } = options;
  const date = new Date(dateString);

  const formatOptions: Intl.DateTimeFormatOptions = {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  };

  if (includeYear) {
    formatOptions.year = "numeric";
  }

  if (includeSeconds) {
    formatOptions.second = "2-digit";
  }

  return date.toLocaleString(i18n.language || "zh-TW", formatOptions);
};

// ============================================================================
// Label Mappings
// ============================================================================

/**
 * Get display label for programming language
 */
const submissionLanguageLabels: Record<string, string> = {
  cpp: "C++",
  python: "Python",
  java: "Java",
  javascript: "JavaScript",
  c: "C",
};

const getLanguageLabel = (language: string): string =>
  submissionLanguageLabels[language] || language;

export {
  formatDate,
  getLanguageLabel,
};
