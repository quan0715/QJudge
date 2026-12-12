import { useTranslation } from "react-i18next";
import type { ContestAnnouncement } from "@/core/entities/contest.entity";
import MarkdownRenderer from "@/shared/ui/markdown/MarkdownRenderer";
import styles from "./StudentExamPage.module.scss";

const TIME: Intl.DateTimeFormatOptions = { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false };

export function OverviewAnnouncements({ announcements }: { announcements: ContestAnnouncement[] }) {
  const { i18n } = useTranslation("contest");
  return (
    <ol className={styles.announcements}>
      {announcements.map((item) => (
        <li key={item.id}>
          <div className={styles.announcementHead}>
            <h3>{item.title}</h3>
            <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(i18n.language, TIME)}</time>
          </div>
          <MarkdownRenderer>{item.content}</MarkdownRenderer>
        </li>
      ))}
    </ol>
  );
}
