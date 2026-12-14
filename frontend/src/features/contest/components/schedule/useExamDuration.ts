import { useTranslation } from "react-i18next";
import { DAY } from "@/shared/ui/kit/dateTime/localTime";

export function useExamDuration() {
  const { t } = useTranslation("contest");
  return (minutes: number) => {
    const days = Math.floor(minutes / DAY);
    const hours = Math.floor((minutes % DAY) / 60);
    const rest = minutes % 60;
    return [
      days && t("examWorkspace.prepare.path.durationDays", "{{count}} 天", { count: days }),
      hours && t("examWorkspace.prepare.path.durationHours", "{{count}} 小時", { count: hours }),
      rest && t("examWorkspace.prepare.path.durationMinutes", "{{count}} 分", { count: rest }),
    ].filter(Boolean).join(" ");
  };
}
