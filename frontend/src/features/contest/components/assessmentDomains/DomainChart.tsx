import { Button } from "@popcornt/ui";
import { motion, useReducedMotion } from "motion/react";
import type { MyDomainResult } from "@/core/entities/assessmentDomain.entity";
import { useTranslation } from "react-i18next";
import { gradeBand } from "../../screens/exam/steps/results/resultsModel";
import { DomainHint } from "./DomainHint";
import styles from "./Domains.module.scss";
import { percent } from "./domainPercent";

/** Keep axes in teacher order. A missing grade must never look like a zero. */
export function DomainChart({ rows, personal = false, selected, onSelect }: {
  rows: (MyDomainResult & { maximum?: number })[];
  personal?: boolean;
  selected?: string;
  onSelect?(name: string): void;
}) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.38, ease: [0.2, 0, 0, 1] as const };
  const { t } = useTranslation("contest");
  const axes = rows.filter(row => row.rate != null);
  const compare = personal && axes.every(row => row.average != null);
  const interactive = !!onSelect || personal;
  function hint(row: (typeof rows)[number]) {
    const coverage = row.maximum == null ? null : t("domains.coverage", {
      count: row.count, points: Math.round(row.maximum * 100) / 100,
    });
    return [row.name, coverage,
      personal && t("domains.personal") + " " + percent(row.rate),
      row.average != null && t("domains.average") + " " + percent(row.average),
    ].filter(Boolean).join(" · ");
  }
  // In the teacher view the comparison key must not push the student list down.
  const legend = (onSelect || compare) && <div className={styles.legend} aria-hidden={!compare}>
    <span>{t("domains.personal")}</span><span>{t("domains.average")}</span>
  </div>;
  if (axes.length < 3) return <div className={styles.bars}>
    {axes.map(row => <div className={styles.row} key={row.name}>
      {interactive ? <DomainHint label={hint(row)}>
        {show => <Button kind="ghost" className={styles.barLabel}
          aria-pressed={onSelect ? selected === row.name : undefined}
          onClick={onSelect ? () => onSelect(row.name) : show}>{row.name}</Button>}
      </DomainHint> : <span className={styles.name}>{row.name}</span>}
      <span className={styles.track} data-grade={gradeBand(row.rate)} data-personal={personal || undefined}>
        <motion.span initial={reduced ? false : { width: "0%" }}
          animate={{ width: percent(row.rate) }} transition={transition} />
        {compare && <i style={{ left: percent(row.average) }} />}
      </span>
      <span>{percent(row.rate)}</span>
    </div>)}
    {legend}
  </div>;
  const at = (index: number, radius: number) => {
    const angle = 2 * Math.PI * index / axes.length;
    return [210 + radius * Math.sin(angle), 145 - radius * Math.cos(angle)];
  };
  const points = (get: (row: MyDomainResult) => number) =>
    axes.map((row, i) => at(i, Math.min(1, get(row)) * 98).join(",")).join(" ");
  const center = points(() => 0);
  const series = personal ? "var(--qj-brand)" : "var(--qj-text-secondary)";
  return <div className={styles.chart}>
    <svg key={axes.length} width="420" height="330" viewBox="0 -18 420 330" role={interactive ? "group" : "img"}
      aria-label={axes.map(row => row.name + " " + percent(row.rate)).join(", ")}>
      {[0.25, 0.5, 0.75, 1].map(r => <polygon key={r} points={points(() => r)} fill="none" stroke="var(--qj-border-strong)" />)}
      {axes.map((row, i) => {
        const [x, y] = at(i, 98);
        return <line key={row.name} x1={210} y1={145} x2={x} y2={y} stroke="var(--qj-border)" />;
      })}
      <motion.polygon initial={reduced ? false : { points: center }}
        animate={{ points: points(row => row.rate!) }} transition={transition}
        fill={series} fillOpacity={personal ? 0.16 : 0.08} stroke={series} strokeWidth={personal ? 3 : 2} />
      {compare && <motion.polygon initial={reduced ? false : { opacity: 0 }}
        animate={{ points: points(row => row.average!), opacity: 1 }} transition={transition}
        points={points(row => row.average!)} fill="none" stroke="var(--qj-text)" strokeWidth={2} strokeDasharray="6 5" />}
      {axes.map((row, i) => {
        const [cx, cy] = at(i, Math.min(1, row.rate!) * 98);
        // Reserve enough horizontal space for the rate even at the outermost score.
        const [labelX, labelY] = at(i, 127);
        // Below the plot the extra line grows toward the polygon.
        const y = labelY > 145 ? labelY + 16 : labelY;
        const x = 210 + (labelX - 210) * 1.24;
        const active = row.name === selected;
        return <DomainHint key={row.name} label={hint(row)}>{show =>
          <g data-grade={gradeBand(row.rate)} className={interactive ? styles.axis : undefined}
            role={interactive ? "button" : undefined} tabIndex={interactive ? 0 : undefined}
            aria-pressed={onSelect ? active : undefined} aria-label={row.name + " " + percent(row.rate)}
            onClick={event => {
              onSelect?.(row.name);
              if (!onSelect || window.matchMedia?.("(hover: none)").matches) show(event);
            }}
            onKeyDown={event => {
              if (interactive && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                if (onSelect) onSelect(row.name);
                else show(event);
              }
            }}>
            <motion.circle initial={reduced ? false : { cx: 210, cy: 145 }}
              animate={{ cx, cy, r: active ? 7 : 5 }} transition={transition}
              fill="var(--grade-mark)" stroke="var(--qj-surface)" strokeWidth={1.5} />
            {interactive && <rect x={x - 48} y={y - 34} width={96} height={54} fill="transparent" />}
            <foreignObject x={x - 48} y={y - 34} width={96} height={32}>
              <div className={styles.axisLabel}><span>{row.name}</span></div>
            </foreignObject>
            <rect x={x - 29} y={y + 1} width={58} height={19} rx={4} fill="var(--grade-tint)" />
            <text x={x} y={y + 15}>{percent(row.rate)}</text>
          </g>}
        </DomainHint>;
      })}
    </svg>
    {legend}
  </div>;
}
