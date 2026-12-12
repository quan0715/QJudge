import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Add, Subtract } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import styles from "./SeatMap.module.scss";

type Props = {
  grid: SeatGrid;
  projection?: boolean;
  reverse?: boolean;
  zoom?: boolean;
  busy?: boolean;
  onLane?: (axis: "row" | "column", index: number, remove: boolean) => void;
  matrixProps?: ComponentProps<"div">;
  children: ReactNode;
};

export function DeskName({ name }: { name: string }) {
  return <strong title={name} className={styles.name}
    data-length={name.length > 10 ? "long" : name.length > 4 ? "medium" : undefined}>{name}</strong>;
}

export function DeskSymbol({ blocked = false, active = false }: { blocked?: boolean; active?: boolean }) {
  return <svg className={styles.symbol} viewBox="0 0 44 36" width="44" height="36" fill="none"
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="40" height="24" rx="2" vectorEffect="non-scaling-stroke" />
    {active && <rect className={styles.trace} x="2" y="3" width="40" height="24" rx="2" pathLength="100" />}
    <path d="M14 31v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1" vectorEffect="non-scaling-stroke" />
    {blocked && <path d="m17 10 10 10m0-10L17 20" vectorEffect="non-scaling-stroke" />}
  </svg>;
}

/** Only the geometry is shared. The public projection receives display names only. */
export default function SeatMap({ grid, projection, reverse, zoom, busy, onLane, matrixProps, children }: Props) {
  const { t } = useTranslation("contest");
  const dimensions = { "--columns": grid[0].length, "--rows": grid.length } as CSSProperties;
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
  const board = <div className={styles.board}>{t("seating.frontWall")}</div>;
  const rear = <div className={styles.rear}>{t("seating.rear")}</div>;
  return (
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}
      data-projection={projection} data-zoom={zoom} data-reverse={reverse} data-painting={Boolean(onLane)}>
      <div className={styles.floor} style={dimensions}>
        {reverse ? rear : board}
        <div {...matrixProps} className={styles.matrix}>
          {grid[0].map((_, c) => ruler("column", c, grid.every(line => line[c] === null)))}
          {grid.map((line, r) => ruler("row", r, line.every(cell => cell === null)))}
          {children}
        </div>
        {reverse ? board : rear}
      </div>
    </div>
  );
}
