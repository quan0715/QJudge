import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import styles from "./SeatMap.module.scss";

type Props = {
  grid: SeatGrid;
  projection?: boolean;
  reverse?: boolean;
  zoom?: boolean;
  painting?: boolean;
  matrixProps?: ComponentProps<"div">;
  children: ReactNode;
};

export function SchoolDesk({ children, className }: { children: ReactNode; className: string }) {
  return <span className={`${styles.desk} ${className}`}>{children}</span>;
}

export function DeskSymbol({ blocked = false }: { blocked?: boolean }) {
  return <svg className={styles.symbol} viewBox="0 0 44 36" width="44" height="36" fill="none"
    stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3" width="40" height="24" rx="2" vectorEffect="non-scaling-stroke" />
    <path d="M14 31v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1" vectorEffect="non-scaling-stroke" />
    {blocked && <path d="m17 10 10 10m0-10L17 20" vectorEffect="non-scaling-stroke" />}
  </svg>;
}

/** Only the geometry is shared. The public projection receives display names only. */
export default function SeatMap({ grid, projection, reverse, zoom, painting, matrixProps, children }: Props) {
  const { t } = useTranslation("contest");
  const columns = grid[0].map((_, c) => projection && grid.every(line => line[c] === null));
  const rows = grid.map(line => projection && line.every(seat => seat === null));
  const lanes = columns.filter(Boolean).length;
  const paths = rows.filter(Boolean).length;
  const dimensions = {
    "--columns": Math.max(1, columns.length - lanes),
    "--rows": Math.max(1, rows.length - paths),
    "--lanes": lanes,
    "--paths": paths,
    "--x-gaps": columns.length - 1,
    "--y-gaps": rows.length - 1,
  } as CSSProperties;
  const board = <div className={styles.board}>{t("seating.frontWall")}</div>;
  const rear = <div className={styles.rear}>{t("seating.rear")}</div>;
  return (
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}
      data-compact={projection && (grid.length >= 8 || columns.length - lanes >= 12)} data-projection={projection} data-zoom={zoom} data-reverse={reverse} data-painting={painting}>
      <div className={styles.floor} style={dimensions}>
        {reverse ? rear : board}
        <div {...matrixProps} className={styles.matrix} style={{
          gridTemplateColumns: columns.map(lane => lane ? "var(--lane)" : "var(--desk-width)").join(" "),
          gridTemplateRows: rows.map(path => path ? "var(--path)" : "minmax(var(--desk-height), auto)").join(" "),
        }}>
          {children}
        </div>
        {reverse ? board : rear}
      </div>
    </div>
  );
}
