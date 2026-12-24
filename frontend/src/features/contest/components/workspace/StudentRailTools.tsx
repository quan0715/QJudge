import { Moon as Asleep, Sun as Light, Translate, QrCode } from "@popcornt/ui";
import { Help } from "@/shared/ui/kit/StudentIcons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUserPreferences } from "@/features/auth/hooks/useUserPreferences";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { AppShellRailButton, Switcher } from "@/shared/ui/kit";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { StudentQrDialog } from "./StudentQrDialog";
import styles from "./StudentExamWorkspace.module.scss";

/**
 * What the student reaches for while answering, kept at the foot of the right rail so the left side stays
 * about the questions: the attendance QR, light or dark, language, and a replay of the interface tour.
 */
export function StudentRailTools({ contest, onHelp }: { contest: ContestDetail; onHelp: () => void }) {
  const { t } = useTranslation("contest");
  const { effectiveTheme, language, updateTheme, updateLanguage } = useUserPreferences();
  const [qr, setQr] = useState(false);
  const dark = effectiveTheme === "dark";
  return (
    <div className={styles.railTools} data-exam-tour="tools">
      {contest.attendanceCheckEnabled && (
        <AppShellRailButton label={t("studentWorkspace.qr", "我的 QR")} icon={<QrCode size={18} />} onClick={() => setQr(true)} />
      )}
      <AppShellRailButton
        label={dark ? t("studentWorkspace.lightMode", "切換淺色模式") : t("studentWorkspace.darkMode", "切換深色模式")}
        icon={dark ? <Light size={18} /> : <Asleep size={18} />}
        onClick={() => void updateTheme(dark ? "light" : "dark")}
      />
      <Switcher
        icon={<Translate size={18} />}
        label={t("studentWorkspace.language", "語言")}
        rail
        side="left"
        align="end"
        items={SUPPORTED_LANGUAGES.map((option) => ({ id: option.id, label: option.label, current: option.id === language }))}
        onSelect={(id) => void updateLanguage(id)}
      />
      <AppShellRailButton label={t("studentWorkspace.help", "介面說明")} icon={<Help size={18} />} onClick={onHelp} />
      <StudentQrDialog contest={contest} open={qr} onClose={() => setQr(false)} />
    </div>
  );
}
