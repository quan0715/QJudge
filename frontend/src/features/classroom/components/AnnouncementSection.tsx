import { Bullhorn, Pin } from "@/shared/ui/kit/TeacherIcons";
import { useTranslation } from "react-i18next";
import type { ClassroomAnnouncement } from "@/core/entities/classroom.entity";
import { Add, ChevronRight, Button, SectionHeader } from "@/shared/ui/kit";
import styles from "./AnnouncementSection.module.scss";

interface AnnouncementSectionProps {
  announcements: ClassroomAnnouncement[];
  isPrivileged: boolean;
  onCreateClick: () => void;
  onView: (announcement: ClassroomAnnouncement) => void;
  compactEmpty?: boolean;
  hideHeader?: boolean;
  title?: string;
  description?: string;
  groupPinned?: boolean;
}

function toPlainExcerpt(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+>]+\s+/gm, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const AnnouncementSection: React.FC<AnnouncementSectionProps> = ({
  announcements,
  isPrivileged,
  onCreateClick,
  onView,
  compactEmpty = false,
  hideHeader = false,
  title,
  description,
  groupPinned = false,
}) => {
  const { t, i18n } = useTranslation("classroom");
  const dateFormat = new Intl.DateTimeFormat(i18n.language || "zh-TW", {
    month: "2-digit",
    day: "2-digit",
  });

  const pinnedAnnouncements = announcements.filter(
    (announcement) => announcement.isPinned,
  );
  const regularAnnouncements = announcements.filter(
    (announcement) => !announcement.isPinned,
  );
  const shouldGroupPinned = groupPinned && pinnedAnnouncements.length > 0;

  const formatShortDate = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "—";
    return dateFormat.format(ms);
  };

  const renderAnnouncementList = (items: ClassroomAnnouncement[]) => (
    <div className={styles.list}>
      {items.map((announcement) => {
        const excerpt = toPlainExcerpt(announcement.content);
        return (
          <button
            key={announcement.id}
            type="button"
            className={styles.row}
            onClick={() => onView(announcement)}
          >
            <span className={styles.date}>
              {formatShortDate(announcement.createdAt)}
            </span>
            <span className={styles.content}>
              <span className={styles.rowTitle}>
                <span className={styles.rowTitleText}>{announcement.title}</span>
                {announcement.isPinned && (
                  <Pin size={14} className={styles.pinIcon} aria-hidden="true" />
                )}
              </span>
              {excerpt ? <span className={styles.excerpt}>{excerpt}</span> : null}
            </span>
            <span className={styles.trailing}>
              {announcement.createdByUsername ? (
                <span className={styles.author}>{announcement.createdByUsername}</span>
              ) : null}
              <ChevronRight size={14} className={styles.chevron} aria-hidden="true" />
            </span>
          </button>
        );
      })}
    </div>
  );

  const showTopHeader = !hideHeader || Boolean(description);

  return (
    <section className={styles.section}>
      {showTopHeader && (
        <div className={styles.header}>
          <div className={styles.titleBlock}>
            {!hideHeader && <h3 className={styles.title}>{title ?? t("announcements")}</h3>}
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {!hideHeader && isPrivileged && (
            <Button kind="primary" size="sm" onClick={onCreateClick}>
              <Add size={16} aria-hidden="true" />
              {t("createAnnouncement")}
            </Button>
          )}
        </div>
      )}
      {announcements.length === 0 ? (
        <div className={compactEmpty ? `${styles.empty} ${styles.emptyCompact}` : styles.empty}>
          <Bullhorn size={20} aria-hidden="true" />
          <span>{t("noAnnouncements")}</span>
        </div>
      ) : shouldGroupPinned ? (
        <div className={styles.groups}>
          <div>
            <SectionHeader count={pinnedAnnouncements.length}>
              {t("announcementPinned", "置頂公告")}
            </SectionHeader>
            {renderAnnouncementList(pinnedAnnouncements)}
          </div>
          {regularAnnouncements.length > 0 ? (
            <div>
              <SectionHeader count={regularAnnouncements.length}>
                {t("announcementAll", "全部公告")}
              </SectionHeader>
              {renderAnnouncementList(regularAnnouncements)}
            </div>
          ) : null}
        </div>
      ) : (
        renderAnnouncementList(announcements)
      )}
    </section>
  );
};
