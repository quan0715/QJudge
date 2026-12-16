import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getContestStandings } from "@/infrastructure/api/repositories";
import { Button } from "@/shared/ui/kit";
import StudentStandingsTable from "../../../components/exam/StudentStandingsTable";
import styles from "./StandingsProjection.module.scss";

// Step by whole rows/columns, clamping the final stop to the end of the table.
function stops(overflow: number, available: number, item: number) {
  if (overflow <= 0 || available <= 0 || item <= 0) return [0];
  const step = Math.max(1, Math.floor((available + 0.5) / item)) * item;
  return Array.from({ length: Math.ceil(overflow / step) + 1 }, (_, i) => Math.min(i * step, overflow));
}

function nearest(offset: number, positions: number[]) {
  return positions.reduce((best, value, i) =>
    Math.abs(offset - value) < Math.abs(offset - positions[best]) ? i : best, 0);
}

function StandingsProjection({ contestId }: { contestId: string }) {
  const { t } = useTranslation("contest");
  const { data, isError, refetch } = useQuery({
    queryKey: ["projectionStandings", contestId],
    queryFn: () => getContestStandings(contestId, "projection"),
    refetchInterval: 10000,
    retry: false,
    gcTime: 0,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState({ x: [0], y: [0] });
  const [index, setIndex] = useState(0);
  const [paused, pause] = useState(false);
  const count = pages.x.length * pages.y.length;
  const ready = !isError && !!data?.rows.length;

  useLayoutEffect(() => {
    const node = scrollRef.current;
    const table = node?.querySelector("table");
    if (!node || !table || !ready) return;

    const measure = () => {
      const head = table.tHead;
      const row = table.tBodies[0]?.rows[0];
      if (!head || !row) return;
      const fixed = Array.from(row.cells).reduce((sum, cell) =>
        getComputedStyle(cell).position === "sticky" ? sum + cell.getBoundingClientRect().width : sum, 0);
      const width = node.clientWidth - fixed;
      // Spread leftover space over whole squares instead of clipping a verdict under the pinned totals.
      const columns = Math.floor(width / 56); // 48px minimum square and an 8px gap
      if (columns > 0 && node.scrollWidth > node.clientWidth) {
        const size = (width / columns - 8).toFixed(2) + "px";
        if (node.style.getPropertyValue("--fit-case") !== size) node.style.setProperty("--fit-case", size);
      }
      const stepX = row.cells[2].getBoundingClientRect().width;
      const stepY = row.getBoundingClientRect().height || row.offsetHeight;
      setPages({
        x: stops(node.scrollWidth - node.clientWidth, width, stepX),
        y: stops(node.scrollHeight - node.clientHeight, node.clientHeight - head.offsetHeight, stepY),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(table);
    return () => observer.disconnect();
  }, [ready]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node || !ready) return;
    const sync = () => setIndex(nearest(node.scrollTop, pages.y) * pages.x.length + nearest(node.scrollLeft, pages.x));
    const manual = () => pause(true);
    const key = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) manual();
    };
    sync();
    node.addEventListener("scroll", sync);
    node.addEventListener("wheel", manual, { passive: true });
    node.addEventListener("pointerdown", manual);
    node.addEventListener("keydown", key);
    return () => {
      node.removeEventListener("scroll", sync);
      node.removeEventListener("wheel", manual);
      node.removeEventListener("pointerdown", manual);
      node.removeEventListener("keydown", key);
    };
  }, [pages, ready]);

  const move = useCallback((direction: number) => {
    const node = scrollRef.current;
    if (!node) return;
    const next = (index + direction + count) % count;
    const top = pages.y[Math.floor(next / pages.x.length)];
    const left = pages.x[next % pages.x.length];
    // Avoid sweeping through the entire class when wrapping back to the top.
    const jump = Math.abs(top - node.scrollTop) > node.clientHeight;
    node.scrollTo({ top, left, behavior: jump ? "instant" : "auto" });
  }, [pages, index, count]);

  useEffect(() => {
    if (paused || count < 2 || !ready) return;
    const timer = window.setTimeout(() => move(1), 12000);
    return () => window.clearTimeout(timer);
  }, [paused, count, move, ready]);

  return <section className={styles.panel}>
    <header>
      <h2>{t("workspace.standings.title", "排行榜")}</h2>
      {ready && count > 1 && <div className={styles.controls}>
        <Button kind="ghost" size="sm" onClick={() => move(-1)}
          aria-label={t("projection.prev")}>‹</Button>
        <span>{index + 1} / {count}</span>
        <Button kind="ghost" size="sm" onClick={() => move(1)}
          aria-label={t("projection.next")}>›</Button>
        <Button kind="ghost" size="sm" onClick={() => pause(!paused)}>
          {paused ? t("projection.play") : t("projection.pause")}
        </Button>
      </div>}
    </header>
    <div className={styles.stage}>
      {isError ? <div role="alert">{t("workspace.standings.failed", "排行榜載入失敗")}
        <Button kind="ghost" size="sm" onClick={() => void refetch()}>{t("common:button.retry")}</Button>
      </div> : !data ? <p role="status">{t("attendance.projection.loading", "載入中")}</p>
        : !data.rows.length ? <p role="status">{t("workspace.standings.empty", "目前沒有排名資料")}</p>
        : <StudentStandingsTable projection data={data} scrollRef={scrollRef} />}
    </div>
  </section>;
}

export default memo(StandingsProjection);
