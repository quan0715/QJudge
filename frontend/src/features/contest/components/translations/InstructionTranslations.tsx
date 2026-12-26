import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/kit";
import { ContestTranslationsProvider } from "./ContestTranslationsProvider";
import { useContestTranslations } from "./ContestTranslations";
import { QuestionTranslationTab } from "./QuestionTranslationTab";
import styles from "./Translations.module.scss";
import { TranslateExamDialog } from "./TranslateExamDialog";

export function InstructionTranslations({ contestId, flush }: { contestId: string; flush(): Promise<void> }) {
  const { t } = useTranslation("contest");
  const [stage, setStage] = useState<"closed" | "saving" | "open">("closed");
  const open = async () => {
    setStage("saving");
    try {
      await flush();
      setStage("open");
    } catch {
      // The prepare page reports failed saves and offers a retry.
      setStage("closed");
    }
  };
  if (stage !== "open") return (
    <Button kind="ghost" size="sm" disabled={stage === "saving"} onClick={() => void open()}>
      {t("translations.instructions")}
    </Button>
  );
  return (
    <ContestTranslationsProvider contestId={contestId} instructions>
      <InstructionEditor />
    </ContestTranslationsProvider>
  );
}

function InstructionEditor() {
  const { t } = useTranslation("contest");
  const translations = useContestTranslations();
  const item = translations?.state?.questions[0];
  const [open, setOpen] = useState(true);
  return (
    <div className={styles.instructions}>
      <Button kind="ghost" size="sm" onClick={() => setOpen(true)}>{t("translations.instructions")}</Button>
      <TranslateExamDialog open={open} onClose={() => setOpen(false)} />
      {item && item.versions.length > 0 && <QuestionTranslationTab questionId={item.id} />}
    </div>
  );
}
