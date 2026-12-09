import type { KeyboardEvent } from "react";
import { OUTCOMES, type Outcome } from "./resultsModel";
import frame from "./UnitStack.module.scss";
import styles from "./QuestionBars.module.scss";

export type BarItem = { id: string; label: string; title: string; counts: Record<Outcome, number> };

type QuestionBarsProps = {
  items: BarItem[];
  highlight: string | null;
  onHover(id: string | null): void;
  onSelect(id: string): void;
  label: string;
};

const WIDTH = 820;
const LEFT = 44;
const RIGHT = 814;
const TOP = 12;
const BASE = 212;
const MAX_BAR = 40;
const GAP = 2;
/** Narrower slots than this label only every other question. */
const LABEL_ROOM = 22;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

const y = (share: number) => BASE - share * (BASE - TOP);

/** One column per question in paper order: full, partial, zero, blank and pending stacked by their share of the class. */
export function QuestionBars({ items, highlight, onHover, onSelect, label }: QuestionBarsProps) {
  const slot = (RIGHT - LEFT) / Math.max(1, items.length);
  const barWidth = Math.max(2, Math.min(MAX_BAR, slot * 0.7));
  const every = slot >= LABEL_ROOM ? 1 : Math.ceil(LABEL_ROOM / slot);
  const dim = highlight !== null && items.some((item) => item.id === highlight);

  function keyDown(event: KeyboardEvent, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(id);
    }
  }

  return (
    <div role="figure" aria-label={label} className={frame.figure}>
      <svg viewBox={`0 0 ${WIDTH} 240`} className={[frame.chart, styles.chart].join(" ")} data-dim={dim || undefined}>
        {TICKS.map((share) => (
          <g key={share}>
            <line x1={LEFT} x2={RIGHT} y1={y(share) + (share === 0 ? 0.5 : 0)} y2={y(share) + (share === 0 ? 0.5 : 0)}
              className={share === 0 ? frame.base : frame.grid} />
            <text x={LEFT - 8} y={y(share) + 4} textAnchor="end" className={frame.tick}>{Math.round(share * 100)}%</text>
          </g>
        ))}
        {items.map((item, index) => {
          const center = LEFT + slot * (index + 0.5);
          const left = center - barWidth / 2;
          const total = OUTCOMES.reduce((sum, outcome) => sum + item.counts[outcome], 0);
          const present = OUTCOMES.filter((outcome) => item.counts[outcome] > 0);
          // Segments share the column less the gaps between them, so every column is the same height.
          const room = BASE - TOP - GAP * Math.max(0, present.length - 1);
          let bottom = BASE;
          return (
            <g key={item.id}>
              <g role="button" tabIndex={0} aria-label={item.title} className={styles.bar} data-hl={highlight === item.id || undefined}
                onClick={() => onSelect(item.id)} onKeyDown={(event) => keyDown(event, item.id)}
                onMouseEnter={() => onHover(item.id)} onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(item.id)} onBlur={() => onHover(null)}>
                <title>{item.title}</title>
                <rect x={center - slot / 2} y={TOP} width={slot} height={BASE - TOP} className={styles.hit} />
                {total > 0 && present.map((outcome) => {
                  const height = (room * item.counts[outcome]) / total;
                  bottom -= height;
                  const top = bottom;
                  bottom -= GAP;
                  return <rect key={outcome} data-outcome={outcome} className={styles.segment} x={left} y={top} width={barWidth} height={height} rx={2} />;
                })}
                <rect x={left - 2} y={TOP - 2} width={barWidth + 4} height={BASE - TOP + 4} rx={3} className={styles.frame} />
              </g>
              {index % every === 0 && <text x={center} y={BASE + 22} textAnchor="middle" className={frame.tick}>{item.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
