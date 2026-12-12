import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { getSeatProjection } from "@/infrastructure/api/repositories";
import styles from "./SeatProjection.module.scss";

export default function SeatProjection({ contestId }: { contestId: string }) {
  const { t } = useTranslation("contest");
  const room = useQuery({
    queryKey: ["seat-projection", contestId],
    queryFn: () => getSeatProjection(contestId),
    refetchInterval: 15000,
    retry: false,
  });
  if (room.isError) return <div className={styles.message} role="alert">
    <p>{t("seating.projectionError")}</p>
    <Button size="sm" kind="secondary" onClick={() => void room.refetch()}>{t("seating.reload")}</Button>
  </div>;
  if (!room.data) return <p className={styles.message} role="status">{t("seating.loading")}</p>;

  const { grid } = room.data;
  const columns = grid[0].map((_, c) =>
    grid.every(row => row[c] === null) ? "var(--aisle-column)" : "minmax(var(--desk-width), 1fr)",
  );
  const aisles = columns.filter(column => column === "var(--aisle-column)").length;
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}>
      <div className={styles.room} style={{ "--seats": columns.length - aisles, "--aisles": aisles } as CSSProperties}>
        <div className={styles.board}>{t("seating.frontWall")}</div>
        <div className={styles.matrix} style={{ gridTemplateColumns: columns.join(" "), gridTemplateRows: grid.map(row =>
          row.every(seat => seat === null) ? "var(--aisle-row)" : "auto",
        ).join(" ") }}>
          {grid.flatMap((row, r) => row.map((seat, c) => {
            const position = `${r + 1}-${c + 1}`;
            return seat === null ? <span key={position} aria-hidden="true" /> :
              <div className={styles.desk} data-occupied={Boolean(seat)} key={position}>
                <span className={styles.position}>{position}</span>
                {seat && <strong>{seat}</strong>}
              </div>;
          }))}
        </div>
        <div className={styles.rear}>{t("seating.rear")}</div>
      </div>
    </div>
  </section>;
}
