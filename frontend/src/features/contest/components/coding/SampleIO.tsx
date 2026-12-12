import { useTranslation } from "react-i18next";
import styles from "./SampleIO.module.scss";

export function SampleIO({ input, output }: { input: string; output: string }) {
  const { t } = useTranslation("problem");
  return (
    <dl className={styles.sample}>
      <div>
        <dt>{t("sample.input", "輸入")}</dt>
        <dd><pre>{input}</pre></dd>
      </div>
      <div>
        <dt>{t("sample.output", "輸出")}</dt>
        <dd><pre>{output}</pre></dd>
      </div>
    </dl>
  );
}
