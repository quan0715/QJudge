import { Document } from "@carbon/icons-react";
import type { BankCategory } from "@/core/entities/question-bank.entity";
import { EntityMark } from "@/shared/ui/avatar";
import { effectiveCoverUrl } from "@/shared/ui/image/coverUrl";
import styles from "./BankGalleryCard.module.scss";

export interface BankGalleryCardProps {
  title: string;
  provider: string;
  category: BankCategory;
  questionCount?: string;
  coverUrl?: string;
  identity: string;
  /** Saved icon key. */
  icon?: string;
  onClick?: () => void;
}

export const BankGalleryCard = ({
  title,
  provider,
  questionCount = "0",
  coverUrl,
  identity,
  icon,
  onClick,
}: BankGalleryCardProps) => {
  const cover = effectiveCoverUrl(coverUrl);
  const bannerStyle = cover
    ? {
        backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, var(--qj-tooltip) 45%, transparent) 0%, transparent 65%), url(${cover})`,
      }
    : undefined;
  const content = (
    <>
      <div
        className={cover ? `${styles.banner} ${styles.bannerWithCover}` : styles.banner}
        style={bannerStyle}
      >
        <h4 className={styles.bannerTitle}>{title}</h4>
        <div className={styles.bannerAvatar}>
          <EntityMark name={title} identity={identity} icon={icon} size="md" />
        </div>
      </div>

      <div className={styles.body}>
        <p className={styles.description}>by {provider}</p>
        <p className={styles.meta}>
          <Document size={14} aria-hidden="true" />
          {questionCount}
        </p>
      </div>

      {/* Mini view for mobile */}
      <div className={styles.miniBody}>
        <div className={styles.miniIcon}>
          <EntityMark name={title} identity={identity} icon={icon} size="md" />
        </div>
        <div className={styles.miniInfo}>
          <h4>{title}</h4>
          <p>
            by {provider}
            {" · "}
            <Document size={12} aria-hidden="true" /> {questionCount}
          </p>
        </div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${styles.galleryCard} ${styles.clickableCard}`}
      >
        {content}
      </button>
    );
  }

  return <div className={styles.galleryCard}>{content}</div>;
};
