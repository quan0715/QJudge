import { FormSection as UiFormSection, type FormSectionProps } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { useTheme } from "../theme/ThemeContext";

export function FormSection(props: FormSectionProps) {
  const { theme } = useTheme();
  const mode = theme === "g100" || theme === "g90" ? "dark" : "light";
  return <UiFormSection as="h3" {...props} data-product="edu" data-theme={mode} />;
}
