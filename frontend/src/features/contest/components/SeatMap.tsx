import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { defaultDoors, doorInView, seatTracks } from "../domain/seatTracks";
import type { SeatDoors, SeatGrid } from "@/core/entities/seatPlan.entity";
import styles from "./SeatMap.module.scss";

type Props = {
  tracks?: ReturnType<typeof seatTracks>;
  doors?: SeatDoors;
  grid: SeatGrid;
  projection?: boolean;
  roomSize?: { rows: number; columns: number; ruler: number };
  offset?: { row: number; column: number };
  compact?: boolean;
  reverse?: boolean;
  zoom?: boolean;
  renderRuler?: (axis: "row" | "column", index: number, aisle: boolean) => ReactNode;
  matrixProps?: ComponentProps<"div">;
  children: ReactNode;
};

const trackTemplate = (aisles: boolean[], size = "var(--cell-size)") =>
  aisles.map(aisle => aisle ? `calc(${size} / 2)` : size).join(" ");

/** Geometry and labels only. Callers decide which information is visible. */
export function SeatTile({ position, name, blocked, children }: {
  position?: string;
  name?: string;
  blocked?: boolean;
  children?: ReactNode;
}) {
  const length = name?.length ?? 0;
  const size = length > 10 ? "long" : length > 4 ? "medium" : length === 4 ? "four" : undefined;
  return <span className={styles.tile} data-seat-tile="" data-blocked={blocked || undefined}
    data-vacant={!!position && !name || undefined} aria-hidden={!position || undefined}>
    {position && <span className={styles.tileHeader}>
      <span className={styles.position}>{position}</span>
      {children}
    </span>}
    {name && <strong title={name} className={styles.name} data-length={size}>{name}</strong>}
  </span>;
}

/** Only the geometry is shared. The public projection receives display names only. */
export default function SeatMap({ grid, tracks = seatTracks(grid), doors = defaultDoors, offset, roomSize, projection, compact, reverse, zoom, renderRuler, matrixProps, children }: Props) {
  const { t } = useTranslation("contest");
  const dimensions = {
    "--columns": tracks.columns.total,
    "--rows": tracks.rows.total,
    "--ruler-space": roomSize && `${roomSize.ruler}px`,
  } as CSSProperties;
  const ruler = (axis: "row" | "column", index: number, aisle: boolean) => {
    if (projection && aisle) return null;
    const vertical = axis === "column";
    const props = {
      className: styles.ruler,
      "data-axis": axis,
      "data-reverse": reverse,
      style: vertical ? { gridColumn: `${index + 1} / span 1` } : { gridRow: `${index + 1} / span 1` },
    };
    return <span key={axis + index} {...props} aria-hidden={!renderRuler || undefined}>
      {renderRuler ? renderRuler(axis, index, aisle) : index + 1 + (offset?.[axis] ?? 0)}
    </span>;
  };
  const wall = (end: "front" | "rear") => {
    const side = doors[end];
    const front = end === "front";
    const top = offset?.row ?? 0;
    const left = offset?.column ?? 0;
    const bottom = top + grid.length;
    const right = left + (grid[0]?.length ?? 0);
    const rows = roomSize?.rows ?? bottom;
    const columns = roomSize?.columns ?? right;
    const edge = front ? top === 0 : bottom === rows;
    const hasDoor = edge && (side === "left" ? left === 0 : side === "right" && right === columns);
    return <div className={styles.wall}>
      {front && left > 0 && <span className={styles.moreLeft}>← <span>{t("projection.columns", { from: 1, to: left })}</span></span>}
      {front && right < columns && <span className={styles.moreRight}><span>{t("projection.columns", { from: right + 1, to: columns })}</span> →</span>}
      {edge ? <span className={front ? styles.board : styles.rear}>{t(front ? "seating.frontWall" : "seating.rear")}</span>
        : <span className={styles.moreRows}>{front ? "↑" : "↓"} {t("projection.rows", {
          from: front ? 1 : bottom + 1, to: front ? top : rows,
        })}</span>}
      {hasDoor && <span className={styles.door} data-side={doorInView(side, reverse)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M0 17h3V3m14 14h3" />
          <path d="M3 3A14 14 0 0 1 17 17" strokeWidth="1" />
        </svg>
        {t(front ? "seating.frontDoor" : "seating.rearDoor")}
      </span>}
    </div>;
  };
  return (
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}
      data-compact={compact} data-projection={projection} data-zoom={zoom} data-reverse={reverse} data-painting={Boolean(renderRuler)}>
      <div className={styles.floor} style={dimensions}>
        {wall(reverse ? "rear" : "front")}
        <div {...matrixProps} className={styles.matrix}
          style={{
            gridTemplateColumns: trackTemplate(tracks.columns.aisles, projection ? "var(--seat-width)" : undefined),
            gridTemplateRows: trackTemplate(tracks.rows.aisles),
          }}>
          {tracks.columns.aisles.map((aisle, c) => ruler("column", c, aisle))}
          {tracks.rows.aisles.map((aisle, r) => ruler("row", r, aisle))}
          {children}
        </div>
        {wall(reverse ? "front" : "rear")}
      </div>
    </div>
  );
}
