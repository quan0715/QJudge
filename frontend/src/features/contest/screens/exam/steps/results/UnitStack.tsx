import { useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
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
  /** A thin line: the lead beside the chart already shows the figure, so its name and note appear only on hover or focus. */
  average: (Mark & { note?: string }) | null;
  highlight: string | null;
  /** The score column picked to narrow the list below, or null for the whole class. */
  selectedColumn: number | null;
  onHover(id: string | null): void;
  /** Picking a block picks its column; picking the picked column again lets it go. */
  onSelectColumn(column: number | null): void;
  label: string;
  /** What the highlighted block's column holds, given its index and how many share it. */
  columnNote?(column: number, count: number): string;
  /** For a student: other blocks are plain grey shapes with no name or focus; only the highlighted one is named. */
  anonymous?: boolean;
};

const WIDTH = 820;
const HEIGHT = 340;
const LEFT = 6;
const RIGHT = 814;
const TOP = 28;
const BASE = 302;
const GAP = 3;
const MAX_BLOCK = 40;

const x = (rate: number) => LEFT + Math.max(0, Math.min(1, rate)) * (RIGHT - LEFT);

/** One rounded block per student, stacked in score columns; the colours already split the class, so no pass line is drawn. */
export function UnitStack({ items, step, ticks, average, highlight, selectedColumn, onHover, onSelectColumn, label, columnNote, anonymous = false }: UnitStackProps) {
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
  const [onAverage, setOnAverage] = useState(false);
  /** The score column under the pointer: the whole column lights up and a click picks it, not only a click on a block. */
  const [hoverColumn, setHoverColumn] = useState<number | null>(null);
  const counts = useMemo(() => {
    const byColumn = new Map<number, number>();
    for (const spot of placed.values()) byColumn.set(spot.column, (byColumn.get(spot.column) ?? 0) + 1);
    return byColumn;
  }, [placed]);
  const split = Boolean(average) && onAverage;
  const dim = !anonymous && !split && highlight !== null && placed.has(highlight);

  function pickColumn(column: number) {
    onSelectColumn(column === selectedColumn ? null : column);
  }

  function pick(id: string) {
    const column = placed.get(id)?.column;
    if (column !== undefined) pickColumn(column);
  }

  function keyDown(event: KeyboardEvent, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(id);
    }
  }

  const tipItem = highlight === null ? undefined : items.find((item) => item.id === highlight);
  const tipSpot = tipItem && placed.get(tipItem.id);
  const tip = anonymous || split || !tipItem || !tipSpot ? null : {
    item: tipItem, column: tipSpot.column,
    count: counts.get(tipSpot.column) ?? 0,
    x: LEFT + (tipSpot.column + 0.5) * columnWidth,
    y: BASE - (tipSpot.level + 1) * pitch,
  };
  const hovered = hoverColumn === null ? null : { column: hoverColumn, count: counts.get(hoverColumn) ?? 0 };
  const columnTip = split || tip || !hovered || !columnNote ? null : {
    ...hovered, x: LEFT + (hovered.column + 0.5) * columnWidth, y: BASE - hovered.count * pitch,
  };

  const averageX = average ? x(average.rate) : 0;
  const averageColumn = average ? Math.min(columns - 1, Math.floor(Math.max(0, average.rate) / step + 1e-9)) : null;

  return (
    <div role="figure" aria-label={label} className={styles.figure}>
      {/* A click on the blank plot lets go of the picked column; blocks stop their own clicks. */}
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={styles.chart} data-dim={dim || undefined} data-split={split || undefined} data-anonymous={anonymous || undefined}
        onClick={() => { if (selectedColumn !== null) onSelectColumn(null); }}>
        {[0.25, 0.5, 0.75, 1].map((share) => {
          const y = BASE - (BASE - TOP) * share;
          return <line key={share} x1={LEFT} x2={RIGHT} y1={y} y2={y} className={styles.grid} />;
        })}
        {selectedColumn !== null && (
          <rect x={LEFT + selectedColumn * columnWidth} y={TOP - 4} width={columnWidth} height={BASE - TOP + 4} className={styles.columnMark} />
        )}
        {hoverColumn !== null && (
          <rect x={LEFT + hoverColumn * columnWidth} y={TOP - 4} width={columnWidth} height={BASE - TOP + 4} className={styles.columnHover}
            data-column-hover />
        )}
        <line x1={LEFT} x2={RIGHT} y1={BASE + 0.5} y2={BASE + 0.5} className={styles.base} />
        {ticks.map((tick, index) => (
          <g key={tick.rate}>
            <line x1={x(tick.rate)} x2={x(tick.rate)} y1={BASE} y2={BASE + 6} className={styles.base} />
            <text x={x(tick.rate)} y={BASE + 24} className={styles.tick}
              textAnchor={index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"}>{tick.label}</text>
          </g>
        ))}
        {/* One strip per filled column, under the blocks: pointing anywhere in it lights the column, a click picks it. */}
        {[...counts.keys()].map((column) => (
          <rect key={column} x={LEFT + column * columnWidth} y={TOP - 4} width={columnWidth} height={BASE - TOP + 4}
            className={styles.columnHit} data-column-hit={column}
            onMouseEnter={() => setHoverColumn(column)} onMouseLeave={() => setHoverColumn(null)}
            onClick={(event) => { event.stopPropagation(); pickColumn(column); }} />
        ))}
        {average && (
          // A wider strip to point at the thin line, laid under the blocks so a block on the average still picks its column.
          <rect x={averageX - 8} y={TOP - 12} width={16} height={BASE - TOP + 12} className={styles.averageHit} data-average-hit
            onMouseEnter={() => setOnAverage(true)} onMouseLeave={() => setOnAverage(false)}
            onClick={(event) => {
              if (averageColumn === null || !counts.has(averageColumn)) return;
              event.stopPropagation();
              pickColumn(averageColumn);
            }} />
        )}
        {items.map((item) => {
          const spot = placed.get(item.id)!;
          const left = LEFT + spot.column * columnWidth + (columnWidth - blockWidth) / 2;
          const top = BASE - (spot.level + 1) * pitch + gap - 1;
          const attention = needsAttention(item.rate);
          if (anonymous) {
            const own = item.id === highlight;
            return (
              <g key={item.id} className={styles.unit} data-hl={own || undefined} data-grade={gradeBand(item.rate)} role={own ? "img" : undefined}
                aria-label={own ? item.title : undefined} aria-hidden={own ? undefined : true}
                style={{ transform: `translate(${left}px, ${top}px)`, "--column": spot.column, "--level": spot.level } as CSSProperties}>
                <g className={styles.rise}><rect width={blockWidth} height={block} rx={radius} /></g>
              </g>
            );
          }
          return (
            <g key={item.id} role="button" tabIndex={0} aria-label={item.title} className={styles.unit}
              style={{ transform: `translate(${left}px, ${top}px)`, "--column": spot.column, "--level": spot.level } as CSSProperties}
              data-tone={attention ? "attention" : "ramp"} data-grade={gradeBand(item.rate)}
              aria-pressed={spot.column === selectedColumn}
              data-out={(selectedColumn !== null && spot.column !== selectedColumn) || undefined}
              data-hl={highlight === item.id || undefined} data-below={(average && item.rate < average.rate) || undefined}
              onClick={(event) => { event.stopPropagation(); pick(item.id); }} onKeyDown={(event) => keyDown(event, item.id)}
              onMouseEnter={() => { onHover(item.id); setHoverColumn(spot.column); }}
              onMouseLeave={() => { onHover(null); setHoverColumn(null); }}
              onFocus={() => onHover(item.id)} onBlur={() => onHover(null)}>
              <title>{item.title}</title>
              {/* Rises from the base when it first appears, column by column from the left. */}
              <g className={styles.rise}>
                <rect width={blockWidth} height={block} rx={radius} />
                {item.label && block >= 14 && <text x={blockWidth / 2} y={block / 2 + 3.8} textAnchor="middle">{item.label}</text>}
              </g>
            </g>
          );
        })}
        {average && (
          // Pointing at the average names it and fades everyone below it, so the split of the class reads at once.
          <g className={styles.average} role="img" aria-label={average.label} tabIndex={0}
            onMouseEnter={() => setOnAverage(true)} onMouseLeave={() => setOnAverage(false)}
            onFocus={() => setOnAverage(true)} onBlur={() => setOnAverage(false)}>
            <line x1={averageX} x2={averageX} y1={TOP - 4} y2={BASE} />
            <rect x={averageX - 3.5} y={TOP - 11} width={7} height={7} transform={`rotate(45 ${averageX} ${TOP - 7.5})`} />
          </g>
        )}
      </svg>
      {split && average && (
        <ChartTip x={x(average.rate) / WIDTH} y={(TOP - 12) / HEIGHT}>
          <strong>{average.label}</strong>
          {average.note && <p>{average.note}</p>}
        </ChartTip>
      )}
      {columnTip && columnNote && (
        <ChartTip x={columnTip.x / WIDTH} y={columnTip.y / HEIGHT}>
          <p>{columnNote(columnTip.column, columnTip.count)}</p>
        </ChartTip>
      )}
      {tip && (
        <ChartTip x={tip.x / WIDTH} y={tip.y / HEIGHT}>
          <strong>{tip.item.title}</strong>
          {columnNote && <p>{columnNote(tip.column, tip.count)}</p>}
        </ChartTip>
      )}
    </div>
  );
}
