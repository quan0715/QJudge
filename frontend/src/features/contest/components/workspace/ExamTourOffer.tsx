import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import styles from "./StudentExamWorkspace.module.scss";

interface Props {
  contestId: string;
  attempt: string;
  preview: boolean;
  onStart: () => void;
}

// Only keep the last attempt for each exam. In restricted browsers, fall back
// to the current page so navigating between questions still works.
const seen = new Map<string, string>();

export function ExamTourOffer({ contestId, attempt, preview, onStart }: Props) {
  const { t } = useTranslation("contest");
  const key = `qj.exam-tour.${preview ? "preview" : "student"}.${contestId}`;
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(key) !== attempt;
    } catch {
      return seen.get(key) !== attempt;
    }
  });

  useEffect(() => {
    if (!visible) return;
    try {
      localStorage.setItem(key, attempt);
    } catch {
      seen.set(key, attempt);
    }
  }, [visible, key, attempt]);

  if (!visible) return null;
  return (
    <section className={styles.offer} aria-label={t("precheck.tour.ask")}>
      <div>
        <strong>{t("precheck.tour.ask")}</strong>
        {!preview && <span>{t("precheck.tour.timing")}</span>}
      </div>
      <div>
        <Button kind="secondary" onClick={() => { setVisible(false); onStart(); }}>
          {t("precheck.tour.watch")}
        </Button>
        <Button kind="primary" onClick={() => setVisible(false)}>
          {t("precheck.tour.skip")}
        </Button>
      </div>
    </section>
  );
}
