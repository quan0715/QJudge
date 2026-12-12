import { useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { Outcome } from "../../../screens/exam/steps/results/resultsModel";
import { ChartTip } from "../../../screens/exam/steps/results/ChartTip";
import frame from "../../../screens/exam/steps/results/UnitStack.module.scss";
import styles from "./ReportQuestionChart.module.scss";

export type QuestionShare = {
  id: string;
  label: string;
  title: string;
  rate: number;
  outcome: Outcome;
  /** What the student scored, as "4 / 6", for the card shown on hover. */
  scoreText: string;
  /** The class's average share of this question's points, 0–1, when the class summary has it. */
  average?: number;
  /** The class's average points, as "3 / 6". */
  averageText?: string;
};

const WIDTH = 820;
const LEFT = 44;
const RIGHT = 814;
const TOP = 12;
const BASE = 302;
const HEIGHT = 330;
const MAX_BAR = 24;
/** Narrower slots than this label only every other question. */
const LABEL_ROOM = 22;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

const y = (rate: number) => BASE - rate * (BASE - TOP);

/**
 * One mark per question in paper order, in the same frame as the class charts. Without class figures each
 * is a column filled to the share of its points the student earned, coloured by how it went. With them each is
 * a dot at that share and a tick at the class average, joined by a line, so a question below the class stands
 * out at a glance.
 */
export function ReportQuestionChart({ items, label }: { items: QuestionShare[]; label: string }) {
  const { t } = useTranslation("contest");
  const [active, setActive] = useState<number | null>(null);
  const slot = (RIGHT - LEFT) / Math.max(1, items.length);
  const barWidth = Math.max(2, Math.min(MAX_BAR, slot * 0.5));
  const every = slot >= LABEL_ROOM ? 1 : Math.ceil(LABEL_ROOM / slot);
  const compare = items.some((item) => item.average !== undefined);
  const dot = Math.max(3, Math.min(8, slot * 0.28));
  const share = (rate: number) => Math.round(Math.max(0, Math.min(1, rate)) * 100) + "%";
  // The card sits over the topmost mark of the question it names.
  const tipTop = (item: QuestionShare) =>
    compare
      ? y(Math.max(item.rate, item.average ?? item.rate))
      : item.outcome === "zero" ? TOP : y(Math.max(0, Math.min(1, item.rate)));
  const tipItem = active === null ? null : items[active];
  return (
    <div role="figure" aria-label={label} className={frame.figure}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={frame.chart}>
        {TICKS.map((rate) => (
          <g key={rate}>
            <line x1={LEFT} x2={RIGHT} y1={y(rate) + (rate === 0 ? 0.5 : 0)} y2={y(rate) + (rate === 0 ? 0.5 : 0)}
              className={rate === 0 ? frame.base : frame.grid} />
            <text x={LEFT - 8} y={y(rate) + 4} textAnchor="end" className={frame.tick}>{Math.round(rate * 100)}%</text>
          </g>
        ))}
        {active !== null && (
          <rect x={LEFT + slot * active} y={TOP - 4} width={slot} height={BASE - TOP + 4} className={frame.columnHover} />
        )}
        {items.map((item, index) => {
          const center = LEFT + slot * (index + 0.5);
          const left = center - barWidth / 2;
          // A zero has no height of its own, so it fills the column in red: a question scored nothing must warn, not look skipped.
          const height = item.outcome === "zero" ? BASE - TOP : Math.max(0, Math.min(1, item.rate)) * (BASE - TOP);
          const radius = Math.min(4, barWidth / 3);
          if (compare) {
            const mine = y(Math.max(0, Math.min(1, item.rate)));
            const average = item.average === undefined ? undefined : y(Math.max(0, Math.min(1, item.average)));
            // The class average is the reference: its tick lands first, then the line and the dot travel from it
            // up or down to the student's own score.
            const lift = average === undefined ? 0 : average - mine;
            const reach = lift > 0 ? "up" : "down";
            return (
              <g key={item.id} style={{ "--index": Math.min(index, 30), "--lift": `${lift}px` } as CSSProperties}>
                {average !== undefined && (
                  <>
                    <rect data-average="" className={styles.tick} x={center - barWidth / 2} y={average - 1} width={barWidth} height={2} />
                    <line data-reach={reach} className={styles.link} x1={center} x2={center} y1={mine} y2={average} />
                  </>
                )}
                <circle data-outcome={item.outcome} className={styles.dot} cx={center} cy={mine} r={dot} />
                {index % every === 0 && <text x={center} y={BASE + 22} textAnchor="middle" className={frame.tick}>{item.label}</text>}
              </g>
            );
          }
          return (
            <g key={item.id}>
              <rect className={styles.track} x={left} y={TOP} width={barWidth} height={BASE - TOP} rx={radius} />
              <g className={styles.rise} style={{ "--index": Math.min(index, 30) } as CSSProperties}>
                {height > 0 && (
                  <rect data-outcome={item.outcome} className={styles.bar} x={left} y={BASE - height} width={barWidth}
                    height={height} rx={Math.min(radius, height / 2)} />
                )}
              </g>
              {index % every === 0 && <text x={center} y={BASE + 22} textAnchor="middle" className={frame.tick}>{item.label}</text>}
            </g>
          );
        })}
        {items.map((item, index) => (
          <rect key={item.id} data-hit="" role="img" aria-label={item.title} tabIndex={0} className={frame.columnHit}
            x={LEFT + slot * index} y={TOP - 4} width={slot} height={BASE - TOP + 4}
            onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(index)} onBlur={() => setActive(null)} />
        ))}
      </svg>
      {tipItem && (
        <ChartTip x={(LEFT + slot * (active! + 0.5)) / WIDTH} y={tipTop(tipItem) / HEIGHT}>
          <strong>{"第 " + tipItem.label + " 題"}</strong>
          <ul>
            <li>
              <i data-outcome={tipItem.outcome} className={styles.tipDot} />
              <span>{t("studentWorkspace.page.tipYou", "你的得分")}</span>
              <span>{tipItem.scoreText}</span>
              <span>{share(tipItem.rate)}</span>
            </li>
            {tipItem.average !== undefined && (
              <li>
                <i className={styles.tipTick} />
                <span>{t("studentWorkspace.page.classAverage", "班級平均")}</span>
                <span>{tipItem.averageText}</span>
                <span>{share(tipItem.average)}</span>
              </li>
            )}
          </ul>
        </ChartTip>
      )}
    </div>
  );
}
