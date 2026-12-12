import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/i18n";
import "@/styles/globals.scss";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageContext";
import { ExamStartSequence } from "@/features/contest/screens/precheck/ExamStartSequence";

function Fixture() {
  const [starts, setStarts] = useState(0);
  return <ThemeProvider><ContentLanguageProvider>
    <ExamStartSequence title="Demo" coding={new URLSearchParams(location.search).has("coding")} starting={starts > 0} onStart={() => setStarts(n => n + 1)} />
    <output data-testid="starts">{starts}</output>
  </ContentLanguageProvider></ThemeProvider>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
