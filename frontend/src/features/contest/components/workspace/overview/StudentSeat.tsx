import { memo, useState } from "react";
import { Maximize } from "@carbon/icons-react";
import { Button, Dialog, DialogBar, DialogBody, DialogClose, DialogTitle } from "@/shared/ui/kit";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useExamRehearsal } from "../../../contexts/ExamRehearsal";
import { rehearsalSeat } from "../../../domain/rehearsal";
import { getMySeat, getSeatPlan } from "@/infrastructure/api/repositories";
import { seatTracks } from "../../../domain/seatTracks";
import SeatMap, { DeskSymbol } from "../../SeatMap";
import styles from "./StudentSeat.module.scss";

// The surrounding countdown ticks every second. Redraw the map only when the seat changes.
export default memo(function StudentSeat({ contestId, userId }: { contestId: string; userId: number }) {
  const { t } = useTranslation("contest");
  const [expanded, setExpanded] = useState(false);
  const rehearsal = !!useExamRehearsal();
  const { data, error } = useQuery({
    queryKey: [rehearsal ? "sample-seat" : "my-seat", contestId, userId],
    queryFn: async () => rehearsal ? { seat: rehearsalSeat(await getSeatPlan(contestId)) } : getMySeat(contestId),
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    gcTime: 0,
    retry: false,
  });
  // A teacher can turn off seating while a candidate is waiting.
  if (error && (error as { status?: number }).status === 404) return null;
  const seat = data?.seat;
  const label = rehearsal ? t("rehearsal.seat") : t("seating.mySeat", "我的座位");
  if (!error && data && "excluded" in data && data.excluded) {
    return <p className={styles.notice} role="status">
      <strong>{label}</strong>{t("seating.noSeatRequired")}
    </p>;
  }
  if (error || !seat) {
    return <p className={styles.notice} role="status">
      <strong>{label}</strong>
      {error ? t("seating.mySeatError", "無法載入座位，請重新整理。")
        : data ? t("seating.noAssignment", "尚未排座，請向監考老師確認。") : t("seating.loading")}
    </p>;
  }

  const { row, column, grid, doors } = seat;
  const tracks = seatTracks(grid);
  const coordinates = t("seating.coordinates", { defaultValue: "第 {{row}} 排 · 第 {{column}} 欄", row, column });
  const map = (
    <SeatMap compact grid={grid} tracks={tracks} doors={doors}>
      {grid.map((line, r) => line.map((desk, c) => (
        <div key={r + "-" + c} data-type={tracks.typeAt(r, c)} aria-hidden="true"
          data-mine={r + 1 === row && c + 1 === column || undefined}>
          {(desk === "" || desk === false) && <DeskSymbol blocked={desk === false} />}
        </div>
      )))}
    </SeatMap>
  );

  return (
    <section className={styles.seating} aria-label={label}>
      <div className={styles.position}>
        <h2>{label}</h2>
        <span role="status" aria-atomic="true">
          <strong>{row}-{column}</strong>
          {coordinates}
        </span>
        <Button kind="ghost" size="sm" className={styles.expand} aria-haspopup="dialog"
          aria-label={t("seating.zoom", "放大檢視")} onClick={() => setExpanded(true)}>
          <Maximize size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className={styles.preview} inert>{map}</div>
      <Dialog open={expanded} onClose={() => setExpanded(false)} size="lg">
        <DialogBar>
          <DialogTitle>{label} {row}-{column} · {coordinates}</DialogTitle>
          <DialogClose label={t("common:button.close", "關閉")} />
        </DialogBar>
        <DialogBody className={styles.room}>{map}</DialogBody>
      </Dialog>
    </section>
  );
});
