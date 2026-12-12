import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Add, Subtract } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { doorInView, seatTracks } from "../domain/seatTracks";
import type { SeatDoors, SeatGrid } from "@/core/entities/seatPlan.entity";
import styles from "./SeatMap.module.scss";

export const seatMotions = ["breathe", "glide", "trace", "off"] as const;
export type SeatMotion = typeof seatMotions[number];

type Props = {
  tracks?: ReturnType<typeof seatTracks>;
  doors?: SeatDoors;
  motion?: SeatMotion;
  grid: SeatGrid;
  projection?: boolean;
  reverse?: boolean;
  zoom?: boolean;
  busy?: boolean;
  onLane?: (axis: "row" | "column", index: number, remove: boolean) => void;
  matrixProps?: ComponentProps<"div">;
  children: ReactNode;
};

const trackTemplate = (aisles: boolean[]) =>
  aisles.map(aisle => aisle ? "calc(var(--cell-size) / 2)" : "var(--cell-size)").join(" ");

export function DeskName({ name }: { name: string }) {
  return <strong title={name} className={styles.name}
    data-length={name.length > 10 ? "long" : name.length > 4 ? "medium" : undefined}>{name}</strong>;
}

export function DeskSymbol({ blocked = false, active = false, phase = 0 }: { blocked?: boolean; active?: boolean; phase?: number }) {
  return <svg className={styles.symbol} viewBox="0 0 44 36" width="44" height="36" fill="none"
    style={active ? { "--phase": `-${phase}s` } as CSSProperties : undefined}
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="40" height="24" rx="2" vectorEffect="non-scaling-stroke" />
    {active && <rect className={styles.trace} x="2" y="3" width="40" height="24" rx="2" pathLength="100" />}
    {active && <path className={styles.glide} d="M15 33h14" pathLength="100" />}
    <path d="M14 31v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1" vectorEffect="non-scaling-stroke" />
    {blocked && <path d="m17 10 10 10m0-10L17 20" vectorEffect="non-scaling-stroke" />}
  </svg>;
}

/** Only the geometry is shared. The public projection receives display names only. */
export default function SeatMap({ grid, tracks = seatTracks(grid), doors, motion, projection, reverse, zoom, busy, onLane, matrixProps, children }: Props) {
  const { t } = useTranslation("contest");
  const dimensions = { "--columns": tracks.columns.total, "--rows": tracks.rows.total } as CSSProperties;
  const ruler = (axis: "row" | "column", index: number, remove: boolean) => {
    const vertical = axis === "column";
    const props = {
      className: styles.ruler,
      "data-axis": axis,
      "data-reverse": reverse,
      style: vertical ? { gridColumn: `${index + 1} / span 1` } : { gridRow: `${index + 1} / span 1` },
    };
    if (!onLane) return <span key={axis + index} {...props} aria-hidden="true">{index + 1}</span>;
    const length = vertical ? grid[0].length : grid.length;
    const action = vertical
      ? remove ? "closeColumn" : reverse ? "addLeft" : "addColumn"
      : remove ? "closeRow" : reverse ? "addAbove" : "addRow";
    const label = `${index + 1} · ${t(`seating.${action}`)}`;
    return <button key={axis + index} type="button" {...props}
      aria-label={label} title={label} disabled={busy || (remove ? length === 1 : length === 40)}
      onPointerDown={event => event.stopPropagation()} onClick={() => onLane(axis, index, remove)}>
      <span>{index + 1}</span>{remove ? <Subtract /> : <Add />}
    </button>;
  };
  const wall = (end: "front" | "rear") => {
    const side = doors?.[end];
    const front = end === "front";
    return <div className={styles.wall}>
      <span className={front ? styles.board : styles.rear}>{t(front ? "seating.frontWall" : "seating.rear")}</span>
      {side && side !== "none" && <span className={styles.door} data-side={doorInView(side, reverse)}>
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
      data-motion={motion} data-projection={projection} data-zoom={zoom} data-reverse={reverse} data-painting={Boolean(onLane)}>
      <div className={styles.floor} style={dimensions}>
        {wall(reverse ? "rear" : "front")}
        <div {...matrixProps} className={styles.matrix}
          style={{ gridTemplateColumns: trackTemplate(tracks.columns.aisles), gridTemplateRows: trackTemplate(tracks.rows.aisles) }}>
          {tracks.columns.aisles.map((aisle, c) => ruler("column", c, aisle))}
          {tracks.rows.aisles.map((aisle, r) => ruler("row", r, aisle))}
          {children}
        </div>
        {wall(reverse ? "front" : "rear")}
      </div>
    </div>
  );
}
