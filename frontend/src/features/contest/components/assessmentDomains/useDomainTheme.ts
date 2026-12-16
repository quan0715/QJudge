import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { useTheme } from "@/shared/ui/theme/ThemeContext";

export function useDomainTheme() {
  const { theme } = useTheme();
  return { "data-product": "edu", "data-theme": theme === "g100" || theme === "g90" ? "dark" : "light" };
}
