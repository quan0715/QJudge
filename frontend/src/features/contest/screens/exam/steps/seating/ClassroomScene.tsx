import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusIndicator } from "@/shared/ui/kit";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { SeatGrid } from "@/core/entities/seatPlan.entity";
import { getParticipantDisplayName, needsAttention } from "@/features/contest/domain/participantRoster";
import { roomState, roomTones } from "./roomState";
import styles from "./ClassroomScene.module.scss";

type Props = {
  grid: SeatGrid;
  roster: Map<string, ContestParticipant>;
  editing: boolean;
  tilted: boolean;
  fit: boolean;
  busy: boolean;
  selected: number[];
  painting: boolean;
  onStrokeStart: () => void;
  onPaint: (row: number, column: number, value: null | "") => void;
  onPick: (row: number, column: number) => void;
};

export default function ClassroomScene({ grid, roster, editing, tilted, fit, busy, selected, painting, onStrokeStart, onPaint, onPick }: Props) {
  const { t } = useTranslation("contest");
  const stroke = useRef<{ pointer: number; value: null | ""; last: string } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(800);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCanvasWidth(entry.contentRect.width));
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  const columns = grid[0].map((_, c) => grid.every(line => line[c] === null) ? 52 : 108);
  const rows = grid.map(line => line.every(seat => seat === null) ? 42 : 80);
  const width = columns.reduce((sum, w) => sum + w, 0) + 56;
  const height = rows.reduce((sum, h) => sum + h, 0) + 112;
  // Orthographic projection. Reserve the rotated footprint and the height of the far wall
  // so the entire room stays reachable, including very wide or very tall halls.
  const angle = tilted ? Math.PI / 21 : 0;
  const pitch = tilted ? Math.PI / 5 : 0;
  const projectedW = width * Math.cos(angle) + height * Math.sin(angle);
  const projectedH = (height * Math.cos(angle) + width * Math.sin(angle)) * Math.cos(pitch);
  const fitHeight = (window.innerHeight * 0.76 - 32) / (projectedH + 80);
  const fitWidth = (canvasWidth - 32) / projectedW;
  const scale = fit ? Math.max(0.05, Math.min(1.12, fitWidth, fitHeight)) : 1.25;
  const stage = { width: Math.ceil(projectedW * scale + 32), height: Math.ceil((projectedH + 80) * scale + 32) };
  const orientation = tilted ? "rotateX(36deg) rotateZ(-8.5714deg)" : "";
  return <div className={styles.viewport} ref={viewport} tabIndex={0} aria-label={t("seating.room")}>
    <div className={styles.stage} style={stage}>
      <div className={styles.floor} data-tilted={tilted} style={{
        width, height, left: (stage.width - width) / 2, top: (stage.height - height) / 2 + 16 * scale,
        transform: `scale(${scale}) ${orientation}`,
      }}>
        <div className={styles.farWall} aria-hidden="true"><i /><i /></div>
        <div className={styles.sideWall} aria-hidden="true" />
        <div className={styles.board}>{t("seating.frontWall")}</div>
        <div aria-hidden="true" className={styles.lectern} />
        <div className={styles.matrix} data-painting={painting || undefined}
          onPointerDown={event => {
            if (!painting || event.button !== 0 || !event.isPrimary) return;
            const cell = (event.target as Element).closest<HTMLButtonElement>("button[data-row]");
            if (!cell) return;
            const r = Number(cell.dataset.row), c = Number(cell.dataset.column);
            const value = grid[r][c] === null ? "" : null;
            stroke.current = { pointer: event.pointerId, last: cell.id, value };
            event.currentTarget.setPointerCapture(event.pointerId);
            onStrokeStart();
            onPaint(r, c, value);
          }}
          onPointerMove={event => {
            const active = stroke.current;
            if (!active || active.pointer !== event.pointerId) return;
            const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>("button[data-row]");
            if (!cell || !event.currentTarget.contains(cell) || cell.id === active.last) return;
            active.last = cell.id;
            onPaint(Number(cell.dataset.row), Number(cell.dataset.column), active.value);
          }}
          onLostPointerCapture={() => { stroke.current = null; }}
          style={{
          gridTemplateColumns: columns.map(w => w + "px").join(" "),
          gridTemplateRows: rows.map(h => h + "px").join(" "),
        }}>
          {grid.map((line, r) => line.map((seat, c) => {
            const id = `${r + 1}-${c + 1}`;
            const person = seat ? roster.get(seat) : undefined;
            const name = person ? getParticipantDisplayName(person) : seat || t("seating.empty");
            const state = person && !editing ? roomState(person) : undefined;
            const alert = !editing && person && needsAttention(person);
            const label = [id, seat === null ? t("seating.path") : name, state && t(`seating.states.${state}`), alert && t("seating.alert")].filter(Boolean).join(" · ");
            return <button type="button" key={id} className={styles.cell} id={`room-cell-${id}`} data-row={r} data-column={c} aria-label={label} title={label}
              data-floor={seat === null || undefined} data-state={state} data-selected={editing && r === selected[0] && c === selected[1] || undefined}
              aria-pressed={editing ? r === selected[0] && c === selected[1] : undefined}
              disabled={busy || (!editing && !person)} onClick={event => { if (!painting || event.detail === 0) onPick(r, c); }}>
              {seat === null ? <span className={styles.path} aria-hidden="true" /> : <>
                <span className={styles.chair} aria-hidden="true" />
                <span className={styles.desk}>
                  <small>{id}</small>
                  {seat && <strong>{name}</strong>}
                  {state && <StatusIndicator {...roomTones[state]}>{t(`seating.states.${state}`)}</StatusIndicator>}
                  {alert && <span className={styles.alert}><StatusIndicator tone="warning" iconOnly>{t("seating.alert")}</StatusIndicator></span>}
                </span>
              </>}
            </button>;
          }))}
        </div>
        <div className={styles.rear}>{t("seating.rear")}</div>
      </div>
    </div>
  </div>;
}
