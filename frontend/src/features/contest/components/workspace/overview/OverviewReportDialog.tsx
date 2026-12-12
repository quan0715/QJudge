import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogTitle,
  Select,
} from "@/shared/ui/kit";
import { downloadMyReport } from "@/infrastructure/api/repositories";
import styles from "./OverviewReportDialog.module.scss";

const LANGUAGES = ["zh-TW", "en", "ja", "ko"] as const;
type Language = (typeof LANGUAGES)[number];
const LANGUAGE_KEY: Record<Language, string> = { "zh-TW": "zhTW", en: "en", ja: "ja", ko: "ko" };
const LANGUAGE_NAME: Record<Language, string> = { "zh-TW": "繁體中文", en: "English", ja: "日本語", ko: "한국어" };

/** Downloads the student's report: the graded report once results are out, the hand-in proof before. */
export function OverviewReportDialog({
  contestId,
  published,
  open,
  onClose,
}: {
  contestId: string;
  published: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("contest");
  const [language, setLanguage] = useState<Language>("zh-TW");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = reportLabel(t, published);
  const close = () => {
    if (downloading) return;
    setError(null);
    onClose();
  };
  const download = async () => {
    setError(null);
    setDownloading(true);
    try {
      await downloadMyReport(contestId, language);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("studentDashboard.report.failedTitle", "下載失敗"));
    } finally {
      setDownloading(false);
    }
  };
  return (
    <Dialog open={open} onClose={close} size="sm">
      <DialogBar>
        <DialogTitle>{title}</DialogTitle>
        <DialogClose label={t("common:button.close", "關閉")} />
      </DialogBar>
      <DialogBody className={styles.body}>
        <Select
          label={t("studentDashboard.report.language", "報告語言")}
          value={language}
          options={LANGUAGES.map((value) => ({
            value,
            label: t("studentDashboard.report.languages." + LANGUAGE_KEY[value], LANGUAGE_NAME[value]),
          }))}
          onChange={setLanguage}
        />
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogCancel onClick={close} disabled={downloading}>
          {t("common:button.cancel", "取消")}
        </DialogCancel>
        <DialogAction onClick={() => void download()} disabled={downloading}>
          {downloading ? t("studentDashboard.report.preparing", "準備中") : t("studentDashboard.report.download", "下載")}
        </DialogAction>
      </DialogFooter>
    </Dialog>
  );
}

export function reportLabel(t: (key: string, fallback: string) => string, published: boolean) {
  return published
    ? t("studentWorkspace.overview.downloadReport", "下載成績報告")
    : t("studentWorkspace.overview.downloadProof", "下載交卷證明");
}
