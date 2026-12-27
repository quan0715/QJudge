import { isSubmissionInProgress } from "@/core/config/status.config";
import { memo, useLayoutEffect, useRef, type Ref } from "react";
import { Avatar, avatarCharacters } from "@popcornt/ui";
import { useTranslation } from "react-i18next";
import type { ScoreboardData, ScoreboardProblemCell } from "@/core/entities/contest.entity";
import { formatScoreCompact as score } from "@/shared/utils/scoreFormat";
import styles from "./StudentStandingsTable.module.scss";

export type TeacherStandingsActions = {
  ranked: boolean;
  selected?: string | null;
  onStudent(id: string): void;
  onSubmissions(studentId: string, problemId: string): void;
  onQuestion?(id: string): void;
};

type Props = { data: ScoreboardData; scrollRef?: Ref<HTMLDivElement> } & (
  | { projection: true; currentUserId?: never; teacher?: never }
  | { projection?: false; currentUserId?: string; teacher?: never }
  | { projection?: false; currentUserId?: never; teacher: TeacherStandingsActions }
);

function StudentStandingsTable({ data, currentUserId, projection, scrollRef, teacher }: Props) {
  const { t } = useTranslation("contest");
  const ranked = teacher?.ranked ?? true;
  const me = !projection && currentUserId ? data.rows.find(row => row.userId === currentUserId) : undefined;
  const mine = useRef<HTMLTableRowElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Reveal the student once on entry. Polling and rank changes must not move the viewport.
  useLayoutEffect(() => {
    const row = mine.current;
    const viewport = panel.current;
    if (!row || !viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const top = viewport.querySelector("thead")?.getBoundingClientRect().bottom ?? bounds.top;
    const rect = row.getBoundingClientRect();
    if (rect.top < top || rect.bottom > bounds.bottom) {
      viewport.scrollTop += (rect.top + rect.bottom - top - bounds.bottom) / 2;
    }
  }, [me?.userId]);

  const label = (key: string, fallback: string) => t(`workspace.standings.${key}`, fallback);
  const cellContent = (cell: ScoreboardProblemCell | undefined, max: number, studentId: string, problemId: string) => {
    const pending = cell?.pending || isSubmissionInProgress(cell?.status);
    if (!cell || (!pending && (!cell.status || cell.status === "NS"))) {
      return <span className={styles.cell} aria-label={t("workspace.status.notSubmitted", "未提交")}>—</span>;
    }
    const accepted = cell.status === "AC";
    const judging = pending && !accepted;
    const verdict = judging ? t("workspace.status.judging", "評測中") : cell.status;
    const detail = t("workspace.standings.detail", "得分 {{score}} / {{max}} · 提交 {{attempts}} 次", {
      score: score(cell.score),
      max: score(cell.max_score ?? max),
      attempts: cell.submission_count ?? cell.tries + Number(judging),
    });
    const description = verdict + " · " + detail;
    const props = { className: styles.cell, title: description, "aria-label": description,
      "data-tone": accepted ? "success" : judging ? "warning" : "danger" };
    return teacher
      ? <button type="button" {...props} onClick={() => teacher.onSubmissions(studentId, problemId)}>{verdict}</button>
      : <span {...props}>{verdict}</span>;
  };
  return <div className={styles.standings} data-projection={projection || undefined}
    data-teacher={teacher ? true : undefined} data-unranked={!ranked || undefined}>
    <div ref={projection ? scrollRef : panel} className={styles.scroll} role="region" aria-label={label("title", "排行榜")} tabIndex={0}>
      <div className={styles.viewport}>
        <table className={styles.table}><thead><tr>
          <th scope="col" hidden={!ranked}>{ranked && label("rank", "名次")}</th><th scope="col">{label("student", "學生")}</th>
          {data.problems.map(p => <th key={p.id} scope="col">
            {teacher?.onQuestion
              ? <button type="button" title={p.title ?? undefined} onClick={() => teacher.onQuestion?.(p.id)}>{p.label}</button>
              : p.label}
          </th>)}
          {teacher?.ranked && <th scope="col">{t("examWorkspace.results.penalty")}</th>}
          <th scope="col">{label("solved", "通過")}</th><th scope="col">{label("score", "分數")}</th>
        </tr></thead><tbody>{data.rows.map(row => {
          const name = teacher || row === me ? row.displayName : row.anonymousName || "—";
          return <tr key={row.userId} aria-selected={teacher?.selected === row.userId || undefined} ref={row === me ? mine : undefined} aria-current={row === me ? "true" : undefined}>
            <td hidden={!ranked}>{ranked && row.rank}</td>
            <th scope="row">
              <div className={styles.identity}>
                {row.avatarSeed != null && <Avatar decorative name="" size="sm"
                  character={avatarCharacters[row.avatarSeed % avatarCharacters.length]} />}
                {teacher
                  ? <button className={styles.name} type="button" title={name} onClick={() => teacher.onStudent(row.userId)}>{name}</button>
                  : <span className={styles.name} title={name}>{name}</span>}
              </div>
            </th>
            {data.problems.map(p => <td key={p.id}>{cellContent(row.problems[p.id] ?? row.problems[p.problemId], p.score, row.userId, p.problemId)}</td>)}
            {teacher?.ranked && <td>{row.penalty}</td>}
            <td>{row.solvedCount}</td><td><strong>{score(row.totalScore)}</strong></td>
        </tr>;
        })}</tbody></table>
      </div>
    </div>
  </div>;
}

export default memo(StudentStandingsTable);
