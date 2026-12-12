import { useQuery } from "@tanstack/react-query";
import { Button } from "@carbon/react";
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
    grid.every(row => row[c] === null) ? "clamp(0.7rem, 2.6vw, 2.5rem)" : "minmax(4rem, 1fr)",
  ).join(" ");
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    <header className={styles.intro}>
      <h1>{t("seating.projection")}</h1>
      <p>{t("seating.projectionGuide")}</p>
    </header>
    <div className={styles.viewport} tabIndex={0} aria-label={t("seating.room")}>
      <div className={styles.room}>
        <div className={styles.board}>{t("seating.frontWall")}</div>
        <div className={styles.matrix} style={{ gridTemplateColumns: columns, gridTemplateRows: grid.map(row =>
          row.every(seat => seat === null) ? "clamp(0.7rem, 2vh, 1.5rem)" : "auto",
        ).join(" ") }}>
          {grid.flatMap((row, r) => row.map((seat, c) => {
            const position = `${r + 1}-${c + 1}`;
            return seat === null ? <span key={position} aria-hidden="true" /> :
              <div className={styles.desk} data-occupied={Boolean(seat)} key={position}>
                <span className={styles.position}>{position}</span>
                {seat && <strong title={seat}>{seat}</strong>}
              </div>;
          }))}
        </div>
        <div className={styles.rear}>{t("seating.rear")}</div>
      </div>
    </div>
  </section>;
}
