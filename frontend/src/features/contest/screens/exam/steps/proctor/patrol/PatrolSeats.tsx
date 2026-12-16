import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Add, Subtract, FitToScreen } from "@popcornt/ui";
import { Button, StatusIndicator } from "@/shared/ui/kit";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import { seatTracks } from "@/features/contest/domain/seatTracks";
import { getParticipantDisplayName } from "@/features/contest/domain/participantRoster";
import { EXAM_STATUS } from "@/features/contest/constants/statusTones";
import { SeatTile } from "@/features/contest/components/SeatMap";
import s from "./Patrol.module.scss";

export function PatrolSeats({ grid, roster, select, selected }: {
  grid: SeatGrid; selected?: string | null; roster: ContestParticipant[]; select(id: string): void;
}) {
  const { t } = useTranslation("contest");
  const [reverse, turn] = useState(false);
  const [scale, zoom] = useState(1);
  const floor = useRef<HTMLDivElement>(null);
  const pinch = useRef(0);
  if (!grid.length) return null;
  const byId = new Map(roster.map(p => [String(p.userId), p]));
  const { columns, rows, typeAt } = seatTracks(grid);
  const change = (v: number) => zoom(Math.min(2, Math.max(.75, v)));
  const distance = (a: React.Touch, b: React.Touch) => Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY);
  return <>
    <div className={s.legend}>
      <div><StatusIndicator tone="success">{t("patrol.done")}</StatusIndicator>
        <StatusIndicator tone="neutral">{t("patrol.waiting")}</StatusIndicator></div>
      <div>
        <Button kind="ghost" aria-pressed={reverse} aria-label={t("projection.rotate")} onClick={() => turn(!reverse)}>180°</Button>
        <Button kind="ghost" aria-label={t("patrol.smaller")} disabled={scale <= .75} onClick={() => change(scale-.25)}><Subtract size={18}/></Button>
        <Button kind="ghost" aria-label={t("patrol.fit")} onClick={() => {
          const node = floor.current;
          if (!node) return;
          const style = getComputedStyle(node);
          const available = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const gaps = (columns.aisles.length - 1) * parseFloat(style.getPropertyValue("--column-gap"));
          const unit = parseFloat(style.getPropertyValue("--desk-width"));
          change(Math.min(1, (available - gaps) / (columns.total * unit)));
          node.scrollTo(0, 0);
        }}><FitToScreen size={18}/></Button>
        <Button kind="ghost" aria-label={t("patrol.larger")} disabled={scale >= 2} onClick={() => change(scale+.25)}><Add size={18}/></Button>
      </div>
    </div>
    <div className={s.floor} ref={floor}
      onTouchStart={({ touches }) => { if (touches.length === 2) pinch.current = distance(touches[0], touches[1]) / scale; }}
      onTouchMove={({ touches }) => { if (touches.length === 2 && pinch.current) change(distance(touches[0], touches[1]) / pinch.current); }}>
      <div style={{
        width: `${Math.max(1, scale) * 100}%`,
        minWidth: `calc(${columns.total * scale} * var(--desk-width) + ${columns.aisles.length - 1} * var(--column-gap))`,
      }}>
        {!reverse && <div className={s.board}>{t("patrol.board")}</div>}
        <div className={s.desks} style={{
          gridTemplateColumns: (reverse ? [...columns.aisles].reverse() : columns.aisles).map(a => a ? ".5fr" : "minmax(0, 1fr)").join(" "),
          gridTemplateRows: (reverse ? [...rows.aisles].reverse() : rows.aisles).map(a => `calc(${a ? "24px" : "var(--desk-height)"} * ${scale})`).join(" "),
        }}>
          {grid.map((_,i) => {
            const r = reverse ? grid.length - i - 1 : i;
            return grid[r].map((_,j) => {
              const c = reverse ? grid[r].length - j - 1 : j;
              const id = grid[r][c];
              const label = (r+1)+"-"+(c+1);
              const p = id && byId.get(String(id));
              if (!p) return <div key={label}>
                {typeAt(r,c) === "desks" && <SeatTile position={label}/>}
                {id === false && <SeatTile blocked/>}
              </div>;
              const displayName = getParticipantDisplayName(p);
              const done = p.checkInState === "confirmed";
              const issue = p.examStatus === "locked" || p.examStatus === "paused";
              return <Button kind="ghost" key={label} className={s.desk} aria-pressed={selected === String(id)} data-done={done} data-issue={issue || undefined}
                aria-label={[label, displayName, t(done ? "patrol.done" : "patrol.waiting"), issue && t(`examStatus.${p.examStatus}`)].filter(Boolean).join(" ")}
                onClick={() => select(String(id))}>
                <SeatTile position={label} name={displayName}>
                  <StatusIndicator iconOnly tone={done ? "success" : "neutral"}/>
                </SeatTile>
                {issue && <span className={s.issue}><StatusIndicator iconOnly {...EXAM_STATUS[p.examStatus]}/></span>}
              </Button>;
            });
          })}
        </div>
        {reverse && <div className={s.board}>{t("patrol.board")}</div>}
      </div>
    </div>
  </>;
}
