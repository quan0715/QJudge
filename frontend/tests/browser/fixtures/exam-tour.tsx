import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/i18n";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import { ThemeProvider } from "@/shared/ui/theme/ThemeContext";
import { ContentLanguageProvider } from "@/shared/contexts/ContentLanguageProvider";
import { ExamStartSequence } from "@/features/contest/screens/precheck/ExamStartSequence";
import { ExamTourOffer } from "@/features/contest/components/workspace/ExamTourOffer";
import { startExamTour } from "@/features/contest/components/workspace/examTour";
import { useTranslation } from "react-i18next";
import styles from "@/features/contest/components/workspace/StudentExamWorkspace.module.scss";

function Fixture() {
  const { t } = useTranslation("contest");
  const params = new URLSearchParams(location.search);
  const coding = params.has("coding");
  const [starts, setStarts] = useState(params.has("resume") ? 1 : 0);
  const [enter, setEnter] = useState(false);
  const tour = () => requestAnimationFrame(() => startExamTour(document.body, t, coding));
  return <ThemeProvider><ContentLanguageProvider>
    {starts ? (
      <div className={styles.card}>
        <ExamTourOffer contestId="fixture" attempt="first" preview={false} onStart={tour} />
        <time data-exam-tour="clock">01:30:00</time>
        <button data-exam-tour="hand-in">交卷</button>
        <section data-exam-tour="questions">題目</section>
        <textarea aria-label="答案" data-exam-tour="answer" />
        <button onClick={tour}>重看操作導覽</button>
      </div>
    ) : enter ? (
      <ExamStartSequence title="Demo" coding={coding} onStart={() => setStarts(n => n + 1)} />
    ) : <button onClick={() => setEnter(true)}>開始作答</button>}
    <output data-testid="starts">{starts}</output>
  </ContentLanguageProvider></ThemeProvider>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
