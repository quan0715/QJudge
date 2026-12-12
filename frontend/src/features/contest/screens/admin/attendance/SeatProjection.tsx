import { seatTracks } from "@/features/contest/domain/seatTracks";
import SeatMap, { DeskName, DeskSymbol } from "../../../components/SeatMap";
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
  const tracks = seatTracks(grid);
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    <SeatMap grid={grid} tracks={tracks} doors={room.data.doors} projection>
      {grid.flatMap((row, r) => row.map((seat, c) => {
        const position = `${r + 1}-${c + 1}`;
        const type = tracks.typeAt(r, c);
        return <div key={position} id={`room-cell-${position}`} data-type={type} aria-hidden={type === "floor" || type === "aisle" || undefined}
          role={seat === false ? "img" : undefined} aria-label={seat === false ? t("seating.blocked") : undefined}>
          {(typeof seat === "string" || seat === false) && <DeskSymbol blocked={seat === false} />}
          {typeof seat === "string" && <span className={styles.position}>{position}</span>}
          {!!seat && <DeskName name={seat} />}
        </div>;
      }))}
    </SeatMap>
  </section>;
}
