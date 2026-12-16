import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Add, Subtract, FitToScreen } from "@popcornt/ui";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { seatTracks } from "@/features/contest/domain/seatTracks";
import { getParticipantDisplayName } from "@/features/contest/domain/participantRoster";
import s from "./Patrol.module.scss";

export function PatrolSeats({ grid, roster, select }: {
  grid: SeatGrid; roster: ContestParticipant[]; select(id: string): void;
}) {
  const { t } = useTranslation("contest");
  const [scale, zoom] = useState(1);
  const floor = useRef<HTMLDivElement>(null);
  const pinch = useRef(0);
  if (!grid.length) return null;
  const byId = new Map(roster.map(p => [String(p.userId), p]));
  const { columns, rows, typeAt } = seatTracks(grid);
  const change = (v: number) => zoom(Math.min(2, Math.max(1, v)));
  const distance = (a: React.Touch, b: React.Touch) => Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY);
  return <>
    <div className={s.legend}>
      <div><StatusIndicator tone="success">{t("patrol.done")}</StatusIndicator>
        <StatusIndicator tone="warning">{t("patrol.waiting")}</StatusIndicator></div>
      <div>
        <Button kind="ghost" aria-label={t("patrol.smaller")} disabled={scale <= 1} onClick={() => change(scale-.25)}><Subtract size={18}/></Button>
        <Button kind="ghost" aria-label={t("patrol.fit")} onClick={() => {zoom(1); floor.current?.scrollTo(0,0);}}><FitToScreen size={18}/></Button>
        <Button kind="ghost" aria-label={t("patrol.larger")} disabled={scale >= 2} onClick={() => change(scale+.25)}><Add size={18}/></Button>
      </div>
    </div>
    <div className={s.floor} ref={floor}
      onTouchStart={({ touches }) => { if (touches.length === 2) pinch.current = distance(touches[0], touches[1]) / scale; }}
      onTouchMove={({ touches }) => { if (touches.length === 2 && pinch.current) change(distance(touches[0], touches[1]) / pinch.current); }}>
      <div style={{ width: scale*100+"%", minWidth: columns.total*68*scale }}>
        <div className={s.board}>{t("patrol.board")}</div>
        <div className={s.desks} style={{
          gridTemplateColumns: columns.aisles.map(a => a ? ".45fr" : "minmax(0, 1fr)").join(" "),
          gridTemplateRows: rows.aisles.map(a => (a ? 24 : 68)*scale+"px").join(" "),
          fontSize: scale*15,
        }}>
          {grid.map((row,r) => row.map((id,c) => {
            const label = (r+1)+"-"+(c+1);
            const p = id && byId.get(String(id));
            if (!p) return <div key={label} data-kind={typeAt(r,c)}>{id === "" ? label : ""}</div>;
            const done = p.checkInState === "confirmed";
            return <Button kind="ghost" key={label} className={s.desk} data-done={done}
              aria-label={[label, getParticipantDisplayName(p), t(done ? "patrol.done" : "patrol.waiting")].join(" ")}
              onClick={() => select(String(id))}>
              <span>{label}<StatusIndicator iconOnly tone={done ? "success" : "warning"}/></span>
              <b>{getParticipantDisplayName(p)}</b>
            </Button>;
          }))}
        </div>
      </div>
    </div>
  </>;
}
