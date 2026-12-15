import type { MyDomainResult } from "@/core/entities/assessmentDomain.entity";
import { useTranslation } from "react-i18next";
import styles from "./Domains.module.scss";

export const percent = (value: number | null | undefined) =>
  value == null ? "—" : Math.round(value * 1000) / 10 + "%";

/** Keep axes in teacher order. A missing grade must never look like a zero. */
export function DomainChart({ rows, personal = false }: { rows: MyDomainResult[]; personal?: boolean }) {
  const { t } = useTranslation("contest");
  const axes = rows.filter(row => row.rate != null);
  const compare = personal && axes.every(row => row.average != null);
  if (axes.length < 3) return <div className={styles.bars}>
    {axes.map(row => <div className={styles.row} key={row.name}>
      <span className={styles.name}>{row.name}</span>
      <span className={styles.track}><span style={{ width: percent(row.rate) }} /></span>
      <span>{percent(row.rate)}</span>
    </div>)}
  </div>;
  const at = (index: number, radius: number) => {
    const angle = 2 * Math.PI * index / axes.length;
    return [210 + radius * Math.sin(angle), 140 - radius * Math.cos(angle)];
  };
  const points = (get: (row: MyDomainResult) => number) =>
    axes.map((row, i) => at(i, Math.min(1, get(row)) * 98).join(",")).join(" ");
  return <div className={styles.chart}>
    <svg width="420" height="284" viewBox="0 0 420 284" role="img"
      aria-label={axes.map(row => row.name + " " + percent(row.rate)).join(", ")}>
      {[0.25, 0.5, 0.75, 1].map(r => <polygon key={r} points={points(() => r)} fill="none" stroke="var(--qj-border-strong)" />)}
      {axes.map((row, i) => {
        const [x, y] = at(i, 98);
        return <line key={row.name} x1={210} y1={140} x2={x} y2={y} stroke="var(--qj-border)" />;
      })}
      <polygon points={points(row => row.rate!)} fill="var(--qj-brand)" fillOpacity={0.12} stroke="var(--qj-brand)" strokeWidth={2} />
      {compare && <polygon points={points(row => row.average!)} fill="none" stroke="var(--qj-teal)" strokeWidth={2} strokeDasharray="5 4" />}
      {axes.map((row, i) => {
        const [cx, cy] = at(i, Math.min(1, row.rate!) * 98);
        const [x, y] = at(i, 122);
        return <g key={row.name}>
          <title>{row.name} {percent(row.rate)}</title>
          <circle cx={cx} cy={cy} r={3.5} fill="var(--qj-brand)" />
          <text x={x} y={y - 1}>{row.name.length > 6 ? row.name.slice(0, 5) + "…" : row.name}</text>
          <text x={x} y={y + 15} fill="var(--qj-brand)">{percent(row.rate)}</text>
        </g>;
      })}
    </svg>
    {compare && <div className={styles.legend}><span>{t("domains.personal")}</span><span>{t("domains.average")}</span></div>}
  </div>;
}

export function DomainBreakdown({ rows }: { rows: MyDomainResult[] }) {
  const { t } = useTranslation("contest");
  const compare = rows.some(row => row.average != null);
  return <div className={styles.summary}>
    <DomainChart rows={rows} personal />
    <table className={styles.table}>
      <thead><tr><th>{t("domains.title")}</th><th>{t("domains.count")}</th>
        <th>{t("domains.personal")}</th>{compare && <th>{t("domains.average")}</th>}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.name}>
        <th scope="row">{row.name}</th><td>{row.count}</td><td>{percent(row.rate)}</td>
        {compare && <td>{percent(row.average)}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}
