import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, IconButton } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import { getSeatProjection } from "@/infrastructure/api/repositories";
import type { SeatPlan } from "@/core/entities/seatPlan.entity";
import { seatSlides, seatTransition, type SeatSlide } from "../../../domain/seatSlides";
import SeatMap, { SeatTile } from "../../../components/SeatMap";
import { SeatSpotlight, type ProjectedSeat } from "./SeatSpotlight";
import styles from "./SeatProjection.module.scss";

type SearchProps = { active: boolean; searching: boolean; closeSearch: () => void; showSeats: () => void };

type Playback = SearchProps & {
  slide: number;
  setSlide: (slide: Playback["slide"]) => void;
  paused: boolean;
  pause: (paused: boolean) => void;
};

const emptyPlan: SeatPlan = { grid: [], version: 0 };

function Carousel({
  plan, searchStatus, paused, pause, slide, setSlide, active, searching, closeSearch, showSeats,
}: Playback & { plan: SeatPlan; searchStatus?: "loading" | "unavailable" }) {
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
  }, [active]);
  const pages = useMemo(() => seatSlides(plan.grid, size.width, size.height), [plan.grid, size]);
  const count = pages.length;
  const seats = useMemo(() => pages.flatMap((page, i) => page.cells.flatMap((row, r) =>
    row.flatMap((name, c) => typeof name === "string" && name.trim() ? [{
      name, page: i, position: `${page.row.start + r + 1}-${page.column.start + c + 1}`,
    }] : []))), [pages]);
  const [selected, select] = useState<ProjectedSeat>();
  // Re-resolve the page on resize and never highlight a replacement occupant.
  const focused = selected && seats.find(s => s.position === selected.position && s.name === selected.name);
  // The physical stage can have a different page size once the map is shown.
  useLayoutEffect(() => {
    if (focused && focused.page !== slide) setSlide(focused.page);
  }, [focused, slide, setSlide]);
  const index = focused?.page ?? slide % (count || 1);
  useEffect(() => {
    if (!selected || searching) return;
    const clear = () => select(undefined);
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") clear(); };
    window.addEventListener("keydown", escape);
    const timer = window.setTimeout(clear, 12000);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", escape);
    };
  }, [searching, selected]);
  const page = pages[index];
  const [leaving, setLeaving] = useState<number>();
  const previous = leaving !== undefined && leaving !== index ? pages[leaving] : undefined;
  const motion = page && previous ? seatTransition(previous, page) : undefined;
  const move = useCallback((step: number) => {
    select(undefined);
    setLeaving(window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches ? index : undefined);
    setSlide((index + count + step) % count);
  }, [count, index, setSlide]);
  useEffect(() => {
    if (paused || searching || focused || count < 2) return;
    const timer = window.setTimeout(() => move(1), 10000);
    return () => window.clearTimeout(timer);
  }, [paused, count, move, searching, focused]);
  const rows = plan.grid.length;
  const columns = plan.grid[0]?.length ?? 0;
  const zone = (page: SeatSlide) => [
    page.row.end - page.row.start < rows && t(!page.row.start ? "projection.frontZone"
      : page.row.end === rows ? "projection.rearZone" : "projection.middleZone"),
    page.column.end - page.column.start < columns && t(!page.column.start ? "projection.leftZone"
      : page.column.end === columns ? "projection.rightZone" : "projection.centerZone"),
  ].filter(Boolean).join(" · ");
  const range = (page: SeatSlide) => t("projection.range", {
    first: page.row.start + 1, last: page.row.end, left: page.column.start + 1, right: page.column.end,
  });
  const renderPage = (part: SeatSlide, exiting: boolean) => (
    <div className={styles.slide} inert={exiting} data-exiting={exiting || undefined}>
      <SeatMap grid={part.cells} tracks={part.tracks} doors={plan.doors} projection roomSize={{ rows, columns, ruler: part.ruler }}
        offset={{ row: part.row.start, column: part.column.start }}>
        {part.cells.map((row, r) => row.map((seat, c) => {
          const position = `${part.row.start + r + 1}-${part.column.start + c + 1}`;
          const type = part.tracks.typeAt(r, c);
          return <div key={position} id={exiting ? undefined : `room-cell-${position}`} data-type={type}
            data-highlight={(!searching && focused?.position === position) || undefined}
            aria-hidden={type === "floor" || type === "aisle" || undefined}
            role={seat === false ? "img" : undefined} aria-label={seat === false ? t("seating.blocked") : undefined}>
            {seat === false && <SeatTile blocked />}
            {typeof seat === "string" && <SeatTile position={position} name={seat} />}
          </div>;
        }))}
      </SeatMap>
    </div>
  );
  const toggle = paused ? t("projection.play") : t("projection.pause");
  const spotlight = searching && <SeatSpotlight seats={seats} close={closeSearch} status={searchStatus} choose={seat => {
    select(seat);
    setLeaving(undefined);
    showSeats();
  }} />;
  if (!active) return spotlight;
  return <section className={styles.projection} aria-label={t("seating.projection")}>
    {spotlight}
    <div className={styles.stage} ref={stage}>
      {page ? <div key={index} className={styles.track} data-motion={motion}
        onAnimationEnd={event => {
          if (event.target === event.currentTarget || motion === "fade") setLeaving(undefined);
        }}>
        {previous && renderPage(previous, true)}
        {renderPage(page, false)}
      </div> : <p className={styles.message}>{t("projection.empty")}</p>}
    </div>
    {(focused || count > 1) && <div className={styles.controls}>
      {count > 1 && <div className={styles.locator} role="group" aria-label={t("seating.projection")}>
        {pages.map((part, i) => (
          <IconButton tooltip={false} key={i} aria-current={i === index ? "location" : undefined}
            label={`${zone(part)} · ${range(part)}`}
            onClick={() => { if (i !== index) move(i - index); }}
            style={{
              top: `${100 * part.row.start / rows}%`, left: `${100 * part.column.start / columns}%`,
              height: `${100 * part.cells.length / rows}%`, width: `${100 * part.cells[0].length / columns}%`,
            }}>
            <svg aria-hidden="true" viewBox={`0 0 ${part.cells[0].length} ${part.cells.length}`} preserveAspectRatio="none">
              <path fill="currentColor" d={part.cells.map((line, r) => line.map((seat, c) =>
                typeof seat === "string" ? `M${c + .16} ${r + .16}h.68v.68h-.68Z` : "").join("")).join("")} />
            </svg>
          </IconButton>
        ))}
      </div>}
      {focused ? <>
        <strong role="status">{focused.name} · {focused.position} {zone(page)}</strong>
        <Button kind="ghost" size="sm" onClick={() => select(undefined)}>{t("projection.clearHighlight")}</Button>
      </> : <>
        <strong><span className={styles.zone}>{zone(page)}</span>{range(page)}</strong>
        <Button kind="ghost" size="sm" onClick={() => move(-1)}>{t("projection.prev")}</Button>
        <span>{index + 1} / {count}</span>
        <Button kind="ghost" size="sm" onClick={() => move(1)}>{t("projection.next")}</Button>
        <Button kind="ghost" size="sm" onClick={() => pause(!paused)}>
          {toggle}
        </Button>
      </>}
    </div>}
  </section>;
}

function SeatProjection({ contestId, ...search }: SearchProps & { contestId: string }) {
  // Keep playback state, but release names and stop polling when neither map nor search is open.
  const [paused, pause] = useState(false);
  const [slide, setSlide] = useState(0);
  return search.active || search.searching ? <Room {...search} contestId={contestId} paused={paused} pause={pause} slide={slide} setSlide={setSlide} /> : null;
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
  if (!playback.searching && room.isPending) return <p className={styles.message} role="status">{t("seating.loading")}</p>;
  if (!playback.searching && !room.data) return <div className={styles.message} role="alert">
    <p>{t("seating.projectionError")}</p>
    <Button size="sm" kind="secondary" onClick={() => void room.refetch()}>{t("seating.reload")}</Button>
  </div>;
  return <div className={styles.room} hidden={!playback.active}>
    <Carousel plan={room.data ?? emptyPlan} {...playback}
      searchStatus={room.data ? undefined : room.isPending ? "loading" : "unavailable"} />
    {room.isError && <p role="status" className={styles.stale}>{t("projection.stale")}</p>}
  </div>;
}

export default memo(SeatProjection);
