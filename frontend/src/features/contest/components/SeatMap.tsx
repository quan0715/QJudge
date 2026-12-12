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
  return <span className={styles.furniture}>
    <svg className={styles.chair} viewBox="0 0 64 30" width="64" height="30" preserveAspectRatio="none" aria-hidden="true">
      <path fill="currentColor" d="M9 0H55V13Q55 20 46 20H18Q9 20 9 13Z" />
      <path className={styles.cushion} d="M11 0H53V12Q53 18 46 18H18Q11 18 11 12Z" />
      <path fill="none" stroke="currentColor" strokeWidth="3" d="M16 16V24M48 16V24" />
      <path fill="currentColor" d="M5 15Q32 26 59 15Q64 14 62 20Q60 29 32 29T2 20Q0 14 5 15Z" />
    </svg>
    <span className={`${styles.tabletop} ${className}`}>{children}</span>
  </span>;
}

/** Only the geometry is shared. The public projection receives display names only. */
export default function SeatMap({ grid, projection, reverse, zoom, painting, matrixProps, children }: Props) {
  const { t } = useTranslation("contest");
  const columns = grid[0].map((_, c) => !painting && grid.every(line => line[c] === null));
  const rows = grid.map(line => !painting && line.every(seat => seat === null));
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
  const board = <div className={styles.board}>
    <span>{t("seating.frontWall")}</span>
  </div>;
  const rear = <div className={styles.rear}>{t("seating.rear")}</div>;
  return (
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}
      data-compact={grid.length >= 8 || columns.length - lanes >= 12} data-projection={projection} data-zoom={zoom} data-reverse={reverse} data-painting={painting}>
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
