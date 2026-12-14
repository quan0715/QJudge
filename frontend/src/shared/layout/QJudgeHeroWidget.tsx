import { SkeletonBlock, SkeletonLine } from "@/shared/ui/kit";
import React from 'react';
import { Theme } from '@carbon/react';
import styles from './QJudgeHeroWidget.module.scss';

export interface QJudgeHeroWidgetProps {
  // Content
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: React.ReactNode;
  badges?: React.ReactNode;
  metadata?: React.ReactNode;
  actions?: React.ReactNode;
  kpiCards?: React.ReactNode;
  progressBar?: React.ReactNode;

  // Visuals
  icon?: React.ComponentType<{ size: number; className?: string }>;
  /** Custom node rendered in the icon slot; takes precedence over `icon`. */
  mark?: React.ReactNode;
  coverUrl?: string;
  backgroundGradient?: string;

  // Bottom Integration
  tabs?: React.ReactNode;
  /** CSS top offset for sticky tab bar (default: '3rem') */
  stickyTop?: string;

  // Layout & State
  maxWidth?: string; // e.g. '84rem'
  loading?: boolean;
  className?: string;
}

/**
 * QJudgeHeroWidget - The standard hero section for entity pages.
 * Renders a "dark" variant when coverUrl or backgroundGradient is provided,
 * otherwise renders a "plain" variant with standard theme colors.
 */
export const QJudgeHeroWidget: React.FC<QJudgeHeroWidgetProps> = ({
  title,
  description,
  breadcrumbs,
  badges,
  metadata,
  actions,
  kpiCards,
  progressBar,
  icon: Icon,
  mark,
  coverUrl,
  backgroundGradient,
  tabs,
  stickyTop,
  maxWidth = '84rem',
  loading = false,
  className = '',
}) => {
  const isDark = Boolean(coverUrl || backgroundGradient);

  if (loading) {
    return (
      <div className={`${styles.heroContainer} ${styles.heroPlain}`} style={{ minHeight: '10rem' }}>
        <div className={styles.inner} style={{ maxWidth }}>
          <div style={{ display: "grid", gap: "var(--qj-space-2)" }}>
            <SkeletonLine size="lg" width="30%" />
            <SkeletonLine width="60%" />
          </div>
          <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem' }}>
            <SkeletonBlock width={100} height={40} />
            <SkeletonBlock width={100} height={40} />
          </div>
        </div>
      </div>
    );
  }

  const containerStyle: React.CSSProperties = {};
  if (coverUrl) {
    containerStyle.backgroundImage = `url(${coverUrl})`;
  } else if (backgroundGradient) {
    containerStyle.background = backgroundGradient;
  }

  const variantClass = isDark ? styles.heroDark : styles.heroPlain;

  return (
    <Theme
      as="section"
      theme={isDark ? "g100" : undefined}
      className={`${styles.heroContainer} ${variantClass} ${className}`}
      style={containerStyle}
    >
      {/* Overlay only for background images to ensure text readability */}
      {Boolean(coverUrl) && <div className={styles.overlay} />}

      <div className={styles.inner} style={{ maxWidth }}>
        {breadcrumbs && (
          <div className={styles.breadcrumbRow}>
            {breadcrumbs}
          </div>
        )}

        <div className={styles.mainRow}>
          <div className={styles.infoCol}>
            {mark ? (
              <div className={styles.iconWrapper}>{mark}</div>
            ) : Icon && (
              <div className={styles.iconWrapper}>
                <Icon size={32} />
              </div>
            )}

            {badges && (
              <div className={styles.badgeRow}>
                {badges}
              </div>
            )}

            <h1 className={styles.title}>
              {title}
            </h1>

            {description && (
              <div className={styles.description}>
                {description}
              </div>
            )}

            {metadata && (
              <div className={styles.metadataRow}>
                {metadata}
              </div>
            )}

            {actions && (
              <div className={styles.actions}>
                {actions}
              </div>
            )}
          </div>

          {kpiCards && (
            <div className={styles.sideCol}>
              <div className={styles.kpiGrid}>
                {kpiCards}
              </div>
            </div>
          )}
        </div>

        {progressBar && (
          <div className={styles.progressBarRow}>
            {progressBar}
          </div>
        )}
      </div>

      {tabs && (
        <div className={styles.tabsBar} style={stickyTop != null ? { top: stickyTop } : undefined}>
          <div className={styles.tabsInner} style={{ maxWidth }}>
            {tabs}
          </div>
        </div>
      )}
    </Theme>
  );
};

export default QJudgeHeroWidget;
