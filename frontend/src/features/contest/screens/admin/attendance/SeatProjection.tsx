import SeatMap, { DeskSymbol, SchoolDesk } from "../../../components/SeatMap";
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
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    <SeatMap grid={grid} projection>
      {grid.flatMap((row, r) => row.map((seat, c) => {
        const position = `${r + 1}-${c + 1}`;
        return seat === null ? <span key={position} aria-hidden="true" /> :
          seat === false ? <div className={styles.blocked} key={position} role="img" aria-label={t("seating.blocked")}>
            <DeskSymbol blocked />
          </div> : <div key={position} data-vacant={!seat || undefined}>
            <SchoolDesk className={styles.desk}>
              <span className={styles.position}>{position}</span>
              {seat && <strong>{seat}</strong>}
            </SchoolDesk>
          </div>;
      }))}
    </SeatMap>
  </section>;
}
