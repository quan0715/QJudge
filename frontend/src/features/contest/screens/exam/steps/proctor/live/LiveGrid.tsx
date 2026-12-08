import { useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "@carbon/icons-react";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveState, LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { LiveWindow } from "./LiveWindow";
import { pageCount, pageRows, type GridLayout } from "./liveWorkbenchModel";
import { useLiveSubscription } from "./useLiveTargets";
import styles from "./LiveWorkbench.module.scss";

type Props = {
  roster: ContestParticipant[];
  snapshot: LiveTargetSnapshot;
  transport: LiveTransport | null;
  state: LiveState;
  layout: GridLayout;
  page: number;
  onPage: (page: number) => void;
  onFocus: (userId: string) => void;
};

/** A page of students as equal windows, laid out by `layout`; picking one opens them in the single view. */
export function LiveGrid({ roster, snapshot, transport, state, layout, page, onPage, onFocus }: Props) {
  const { t } = useTranslation("contest");
  const size = layout.perPage;
  const pages = pageCount(roster.length, size);
  const current = Math.min(page, pages - 1);
  const visible = useMemo(() => pageRows(roster, current, size), [roster, current, size]);
  const targets = useMemo(() => new Map(snapshot.targets.map((target) => [target.userId, target])), [snapshot.targets]);
  useLiveSubscription(transport, snapshot, visible.map((participant) => String(participant.userId)));

  return <div className={styles.gridView}>
    <div className={styles.grid} style={{ "--grid-columns": layout.columns, "--grid-rows": layout.rows } as CSSProperties}>
      {visible.map((participant) => (
        <LiveWindow key={participant.userId} participant={participant} target={targets.get(String(participant.userId))}
          transport={transport} state={state} variant="tile" onOpen={onFocus} />
      ))}
      {visible.length === 0 && <p className={styles.empty}>{t("proctoringPanel.noMatches", "沒有符合條件的考生")}</p>}
    </div>
    <div className={styles.pager}>
      <span>{t("proctoringPanel.pageCount", "第 {{page}}／{{pages}} 頁・{{count}} 人", { page: current + 1, pages, count: roster.length })}</span>
      <button type="button" className={styles.squareButton} aria-label={t("proctoringPanel.previousPage", "上一頁")}
        disabled={current === 0} onClick={() => onPage(current - 1)}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" className={styles.squareButton} aria-label={t("proctoringPanel.nextPage", "下一頁")}
        disabled={current + 1 >= pages} onClick={() => onPage(current + 1)}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  </div>;
}
