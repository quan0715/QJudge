import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { ChartTip } from "../results/ChartTip";
import frame from "../results/UnitStack.module.scss";
import type { IssueKind, ScoreBar, ScoreBarGroup } from "./prepareModel";
import styles from "./ScoreBars.module.scss";

type ScoreBarsProps = {
  bars: ScoreBar[];
  groups: ScoreBarGroup[];
  groupLabel(key: string): string;
  issueLabel(kind: IssueKind): string;
  /** Names the chart for assistive technology. */
  label: string;
  onSelect(id: string): void;
};

const WIDTH = 820;
const LEFT = 4;
const RIGHT = 816;
const TOP = 18;
const BASE = 196;
const HEIGHT = 224;
const MAX_BAR = 28;
/** A question with no score still keeps a sliver, so its place on the paper shows. */
const TRACK = 4;
/** Narrower slots than this label only every other question. */
const LABEL_ROOM = 22;

/** One column per question in paper order, as tall as its share of the highest score; questions that need fixing are outlined. */
export function ScoreBars({ bars, groups, groupLabel, issueLabel, label, onSelect }: ScoreBarsProps) {
  const { t } = useTranslation("contest");
  const [highlight, setHighlight] = useState<string | null>(null);
  const slot = (RIGHT - LEFT) / Math.max(1, bars.length);
  const barWidth = Math.max(3, Math.min(MAX_BAR, slot * 0.62));
  const every = slot >= LABEL_ROOM ? 1 : Math.ceil(LABEL_ROOM / slot);
  const tipIndex = bars.findIndex((bar) => bar.id === highlight);
  const tipBar = tipIndex >= 0 ? bars[tipIndex] : null;
  const points = (score: number) => t("examWorkspace.prepare.scorePoints", "{{score}} 分", { score: formatScoreCompact(score) });
  const titleOf = (bar: ScoreBar) =>
    [groupLabel(bar.group) + " " + bar.label, points(bar.score), ...bar.issues.map(issueLabel)].join(" · ");

  function keyDown(event: KeyboardEvent, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(id);
    }
  }

  return (
    <div className={styles.root}>
      <div role="figure" aria-label={label} className={frame.figure}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={frame.chart} data-dim={tipBar ? true : undefined}>
          <line x1={LEFT} x2={RIGHT} y1={BASE + 0.5} y2={BASE + 0.5} className={frame.base} />
          {bars.map((bar, index) => {
            const center = LEFT + slot * (index + 0.5);
            const left = center - barWidth / 2;
            const height = bar.counted ? Math.max(TRACK, bar.share * (BASE - TOP)) : TRACK;
            const flagged = bar.issues.length > 0;
            return (
              <g key={bar.id}>
                <g role="button" tabIndex={0} aria-label={titleOf(bar)} className={styles.bar}
                  data-issue={flagged ? "true" : undefined} data-counted={bar.counted ? "true" : "false"} data-hl={highlight === bar.id || undefined}
                  onClick={() => onSelect(bar.id)} onKeyDown={(event) => keyDown(event, bar.id)}
                  onMouseEnter={() => setHighlight(bar.id)} onMouseLeave={() => setHighlight(null)}
                  onFocus={() => setHighlight(bar.id)} onBlur={() => setHighlight(null)}>
                  <rect x={center - slot / 2} y={0} width={slot} height={BASE} className={styles.hit} />
                  <rect x={left} y={BASE - height} width={barWidth} height={height} rx={Math.min(3, barWidth / 3)} className={styles.column} />
                  {flagged && <text x={center} y={BASE - height - 6} textAnchor="middle" className={styles.flag}>!</text>}
                </g>
                {index % every === 0 && <text x={center} y={BASE + 20} textAnchor="middle" className={frame.tick}>{bar.label}</text>}
              </g>
            );
          })}
        </svg>
        {tipBar && (
          <ChartTip x={(LEFT + slot * (tipIndex + 0.5)) / WIDTH} y={TOP / HEIGHT}>
            <strong>{groupLabel(tipBar.group)} {tipBar.label}</strong>
            <ul>
              <li><span>{points(tipBar.score)}</span></li>
              {tipBar.issues.map((kind) => <li key={kind} className={styles.tipIssue}><span>{issueLabel(kind)}</span></li>)}
            </ul>
          </ChartTip>
        )}
      </div>
      <div className={styles.groups}>
        {groups.map((group) => (
          <span key={group.key + group.first} style={{ flexGrow: group.count }}>
            {groupLabel(group.key)} {group.first === group.last ? group.first : group.first + "–" + group.last} · {points(group.score)}
          </span>
        ))}
      </div>
    </div>
  );
}
