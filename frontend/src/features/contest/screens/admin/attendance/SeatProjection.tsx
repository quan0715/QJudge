import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { getSeatProjection } from "@/infrastructure/api/repositories";
import type { SeatPlan } from "@/core/entities/seatPlan.entity";
import { seatSlides } from "../../../domain/seatSlides";
import SeatMap, { DeskName, DeskSymbol } from "../../../components/SeatMap";
import styles from "./SeatProjection.module.scss";

type Playback = {
  slide: { index: number; direction: number };
  setSlide: (slide: Playback["slide"]) => void;
  paused: boolean;
  pause: (paused: boolean) => void;
};

function Carousel({ plan, paused, pause, slide, setSlide }: Playback & { plan: SeatPlan }) {
  const { t } = useTranslation("contest");
  const stage = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ width: 1024, height: 600 });
  useLayoutEffect(() => {
    if (!stage.current || typeof ResizeObserver === "undefined") return;
    // Restore the paused page at the actual projector size before the first paint.
    const measure = ({ width, height }: DOMRectReadOnly) => {
      if (width && height) resize(previous =>
        previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure(stage.current.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const pages = useMemo(() => seatSlides(plan.grid, size.width, size.height), [plan.grid, size]);
  const count = pages.length;
  const index = slide.index % (count || 1);
  const page = pages[index];
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setTimeout(() => {
      setSlide({ index: (index + 1) % count, direction: 1 });
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [index, paused, count, setSlide]);
  const move = (direction: number) => setSlide({ index: (index + count + direction) % count, direction });
  const toggle = paused ? t("projection.play") : t("projection.pause");
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    <div className={styles.stage} ref={stage}>
      {page ? <div key={index} className={styles.slide} data-direction={slide.direction}>
        <SeatMap grid={page.cells} tracks={page.tracks} doors={plan.doors} projection
          offset={{ row: page.row.start, column: page.column.start }}>
          {page.cells.map((row, r) => row.map((seat, c) => {
            const position = `${page.row.start + r + 1}-${page.column.start + c + 1}`;
            const type = page.tracks.typeAt(r, c);
            return <div key={position} id={`room-cell-${position}`} data-type={type}
              aria-hidden={type === "floor" || type === "aisle" || undefined}
              role={seat === false ? "img" : undefined} aria-label={seat === false ? t("seating.blocked") : undefined}>
              {(typeof seat === "string" || seat === false) && <DeskSymbol blocked={seat === false} />}
              {typeof seat === "string" && <span className={styles.position}>{position}</span>}
              {typeof seat === "string" && seat && <DeskName name={seat} />}
            </div>;
          }))}
        </SeatMap>
      </div> : <p className={styles.message}>{t("projection.empty")}</p>}
    </div>
    {count > 1 && <div className={styles.controls}>
      <strong>{t("projection.range", { first: page.row.start + 1, last: page.row.end,
        left: page.column.start + 1, right: page.column.end })}</strong>
      <Button kind="ghost" size="sm" onClick={() => move(-1)}>{t("projection.prev")}</Button>
      <span>{index + 1} / {count}</span>
      <Button kind="ghost" size="sm" onClick={() => move(1)}>{t("projection.next")}</Button>
      <Button kind="ghost" size="sm" onClick={() => pause(!paused)}>
        {toggle}
      </Button>
    </div>}
  </section>;
}

function SeatProjection({ contestId, active }: { contestId: string; active: boolean }) {
  // Preserve playback only. Remove names from the DOM and stop polling while the chart is hidden.
  const [paused, pause] = useState(false);
  const [slide, setSlide] = useState({ index: 0, direction: 0 });
  return active ? <Room contestId={contestId} paused={paused} pause={pause} slide={slide} setSlide={setSlide} /> : null;
}

function Room({ contestId, ...playback }: Playback & { contestId: string }) {
  const { t } = useTranslation("contest");
  const room = useQuery({
    queryKey: ["seat-projection", contestId],
    queryFn: async () => {
      try {
        return await getSeatProjection(contestId);
      } catch (error) {
        // Replace cached names immediately if the plan was withdrawn or access was lost.
        if ([401, 403, 404].includes((error as { status: number }).status)) return null;
        throw error;
      }
    },
    gcTime: 0,
    refetchInterval: 15000,
    retry: false,
  });
  if (room.isPending) return <p className={styles.message} role="status">{t("seating.loading")}</p>;
  if (!room.data) return <div className={styles.message} role="alert">
    <p>{t("seating.projectionError")}</p>
    <Button size="sm" kind="secondary" onClick={() => void room.refetch()}>{t("seating.reload")}</Button>
  </div>;
  return <div className={styles.room}>
    <Carousel plan={room.data} {...playback} />
    {room.isError && <p role="status" className={styles.stale}>{t("projection.stale")}</p>}
  </div>;
}

export default memo(SeatProjection);
