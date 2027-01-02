import React from "react";
import styles from "./AcrBadge.module.scss";
import { useTranslation } from "react-i18next";

export interface AcrBadgeProps {
  value?: number; // 0-100 or 0-1
  className?: string;
  label?: string;
}

const formatRate = (value?: number) => {
  if (value === undefined || value === null) return 0;
  const rate = value > 1 ? value : value * 100;
  const rounded = Number.isFinite(rate) ? rate : 0;
  return Math.max(0, Math.min(rounded, 100));
};

const getRingColor = (rate: number) => {
  if (rate >= 60) return "var(--qj-success)";
  if (rate >= 40) return "var(--qj-warning)";
  return "var(--qj-danger)";
};

export const AcrBadge: React.FC<AcrBadgeProps> = ({
  value,
  className,
  label: propLabel,
}) => {
  const { t } = useTranslation("problem");
  const rate = formatRate(value);
  const label = propLabel || t("list.acrRate", "AC Rate");
  const display = `${label}: ${rate.toFixed(1).replace(/\.0$/, "")}%`;
  const ring = (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" strokeWidth="2">
      <circle cx="8" cy="8" r="6" stroke="var(--qj-border-strong)" />
      <circle cx="8" cy="8" r="6" stroke={getRingColor(rate)} pathLength="100"
        strokeDasharray={`${rate} 100`} transform="rotate(-90 8 8)" />
    </svg>
  );

  return (
    <span className={[styles.rate, className].filter(Boolean).join(" ")} title={display}>
      {ring}
      <span>{display}</span>
    </span>
  );
};

export default AcrBadge;
