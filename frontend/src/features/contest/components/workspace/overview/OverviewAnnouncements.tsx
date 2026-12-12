import { useTranslation } from "react-i18next";
import type { getContestAnnouncements } from "@/infrastructure/api/repositories";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./StudentExamPage.module.scss";

const TIME: Intl.DateTimeFormatOptions = { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false };

export function OverviewAnnouncements({ announcements }: { announcements: Awaited<ReturnType<typeof getContestAnnouncements>> }) {
  const { i18n } = useTranslation("contest");
  return (
    <ol className={styles.announcements}>
      {announcements.map((item) => (
        <li key={item.id}>
          <div className={styles.announcementHead}>
            <h3>{item.title}</h3>
            <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(i18n.language, TIME)}</time>
          </div>
          <MarkdownRenderer>{item.content}</MarkdownRenderer>
        </li>
      ))}
    </ol>
  );
}
