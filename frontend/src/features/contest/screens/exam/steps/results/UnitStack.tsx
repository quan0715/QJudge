import { useMemo, type KeyboardEvent } from "react";
import { needsAttention, gradeBand, stackColumns } from "./resultsModel";
import { ChartTip } from "./ChartTip";
import styles from "./UnitStack.module.scss";

export type StackItem = { id: string; rate: number; label?: string; title: string };

type Mark = { rate: number; label: string };

type UnitStackProps = {
  items: StackItem[];
  /** Column width as a share of the full score: 0.05 for students, 0.1 for questions. */
  step: number;
  ticks: Mark[];
  threshold: Mark;
  average: Mark | null;
  highlight: string | null;
  onHover(id: string | null): void;
  onSelect(id: string): void;
  label: string;
  /** What the highlighted block's column holds, given its index and how many share it. */
  columnNote?(column: number, count: number): string;
};

const WIDTH = 820;
const HEIGHT = 340;
const LEFT = 6;
const RIGHT = 814;
const TOP = 28;
const BASE = 302;
const GAP = 3;
const MAX_BLOCK = 40;
const PILL_CHAR = 7.6;

const x = (rate: number) => LEFT + Math.max(0, Math.min(1, rate)) * (RIGHT - LEFT);

/** One rounded block per student or question, stacked in score columns, with the attention line and the average pinned on top. */
export function UnitStack({ items, step, ticks, threshold, average, highlight, onHover, onSelect, label, columnNote }: UnitStackProps) {
  const placed = useMemo(() => stackColumns(items, step), [items, step]);
  const columns = Math.round(1 / step);
  const columnWidth = (RIGHT - LEFT) / columns;
  const tallest = Math.max(0, ...[...placed.values()].map((spot) => spot.level + 1));
  // A tall column shrinks its blocks and gaps together, so its top never leaves the plot.
  const pitch = tallest ? Math.min(MAX_BLOCK + GAP, (BASE - TOP) / tallest) : MAX_BLOCK + GAP;
  const gap = Math.min(GAP, pitch / 4);
  const block = pitch - gap;
  const blockWidth = Math.max(2, Math.min(columnWidth - 4, columnWidth * 0.64));
  const radius = Math.min(6, blockWidth / 3, block / 3);
  const dim = highlight !== null && placed.has(highlight);

  function keyDown(event: KeyboardEvent, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(id);
    }
  }

  const tipItem = highlight === null ? undefined : items.find((item) => item.id === highlight);
  const tipSpot = tipItem && placed.get(tipItem.id);
  const tip = tipItem && tipSpot ? {
    item: tipItem, column: tipSpot.column,
    count: [...placed.values()].filter((spot) => spot.column === tipSpot.column).length,
    x: LEFT + (tipSpot.column + 0.5) * columnWidth,
    y: BASE - (tipSpot.level + 1) * pitch,
  } : null;

  const averageX = average ? x(average.rate) : 0;
  const pillWidth = average ? average.label.length * PILL_CHAR + 16 : 0;
  const thresholdX = x(threshold.rate);
  // The average's pill sits on the side away from the attention line, and stays inside the plot.
  const pillRight = average ? average.rate >= threshold.rate : true;
  const pillLeft = pillRight && averageX + 10 + pillWidth <= RIGHT ? averageX + 10 : Math.max(LEFT, averageX - 10 - pillWidth);
  const thresholdOnLeft = !average || pillLeft > thresholdX;

  return (
    <div role="figure" aria-label={label} className={styles.figure}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.chart} data-dim={dim || undefined}>
        {[0.25, 0.5, 0.75, 1].map((share) => {
          const y = BASE - (BASE - TOP) * share;
          return <line key={share} x1={LEFT} x2={RIGHT} y1={y} y2={y} className={styles.grid} />;
        })}
        <line x1={LEFT} x2={RIGHT} y1={BASE + 0.5} y2={BASE + 0.5} className={styles.base} />
        {ticks.map((tick, index) => (
          <g key={tick.rate}>
            <line x1={x(tick.rate)} x2={x(tick.rate)} y1={BASE} y2={BASE + 6} className={styles.base} />
            <text x={x(tick.rate)} y={BASE + 24} className={styles.tick}
              textAnchor={index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"}>{tick.label}</text>
          </g>
        ))}
        <line x1={thresholdX} x2={thresholdX} y1={TOP - 2} y2={BASE} className={styles.threshold} />
        <text x={thresholdOnLeft ? thresholdX - 6 : thresholdX + 6} y={TOP + 6} textAnchor={thresholdOnLeft ? "end" : "start"}
          className={styles.thresholdLabel}>{threshold.label}</text>
        {items.map((item) => {
          const spot = placed.get(item.id)!;
          const left = LEFT + spot.column * columnWidth + (columnWidth - blockWidth) / 2;
          const top = BASE - (spot.level + 1) * pitch + gap - 1;
          const attention = needsAttention(item.rate);
          return (
            <g key={item.id} role="button" tabIndex={0} aria-label={item.title} className={styles.unit}
              style={{ transform: `translate(${left}px, ${top}px)` }}
              data-tone={attention ? "attention" : "ramp"} data-grade={gradeBand(item.rate)}
              data-hl={highlight === item.id || undefined}
              onClick={() => onSelect(item.id)} onKeyDown={(event) => keyDown(event, item.id)}
              onMouseEnter={() => onHover(item.id)} onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(item.id)} onBlur={() => onHover(null)}>
              <title>{item.title}</title>
              <rect width={blockWidth} height={block} rx={radius} />
              {item.label && block >= 14 && <text x={blockWidth / 2} y={block / 2 + 3.8} textAnchor="middle">{item.label}</text>}
            </g>
          );
        })}
        {average && (
          <g className={styles.average}>
            <line x1={averageX} x2={averageX} y1={10} y2={BASE} />
            <rect x={averageX - 4} y={6} width={8} height={8} transform={`rotate(45 ${averageX} 10)`} />
            <rect x={pillLeft} y={1} width={pillWidth} height={22} rx={11} />
            <text x={pillLeft + pillWidth / 2} y={16.5} textAnchor="middle">{average.label}</text>
          </g>
        )}
      </svg>
      {tip && (
        <ChartTip x={tip.x / WIDTH} y={tip.y / HEIGHT}>
          <strong>{tip.item.title}</strong>
          {columnNote && <p>{columnNote(tip.column, tip.count)}</p>}
        </ChartTip>
      )}
    </div>
  );
}
