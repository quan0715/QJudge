import { useTranslation } from "react-i18next";
import styles from "./CodingGuide.module.scss";

const verdicts = {
  AC: "Accepted",
  WA: "Wrong Answer",
  TLE: "Time Limit Exceeded",
  MLE: "Memory Limit Exceeded",
  RE: "Runtime Error",
  CE: "Compilation Error",
  KR: "Keyword Restriction",
  SE: "System Error",
} as const;

export function CodingGuide({ hideTitle = false }: { hideTitle?: boolean }) {
  const { t } = useTranslation("contest");
  return (
    <section className={styles.guide}>
      {!hideTitle && <h3>{t("codingGuide.title")}</h3>}
      {(["input", "submit", "limits"] as const).map((topic) => (
        <div key={topic}>
          <h4>{t(`codingGuide.${topic}`)}</h4>
          <p>{t(`codingGuide.${topic}Text`)}</p>
          {topic === "limits" && <p>{t("codingGuide.conduct")}</p>}
        </div>
      ))}
      <h4>{t("codingGuide.verdicts")}</h4>
      <dl>
        {Object.entries(verdicts).map(([code, name]) => (
          <div key={code}>
            <dt><strong>{code}</strong> {name}</dt>
            <dd>{t(`codingGuide.${code}`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
