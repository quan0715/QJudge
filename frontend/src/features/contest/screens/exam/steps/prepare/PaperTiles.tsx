import type { CSSProperties } from "react";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { scoreByGroup, type IssueKind, type PaperTile } from "./prepareModel";
import styles from "./PaperTiles.module.scss";

type PaperTilesProps = {
  tiles: PaperTile[];
  label: string;
  /** Each type's total under the bar; a coding exam has only one type. */
  sums?: boolean;
  groupLabel(key: string): string;
  issueLabel(kind: IssueKind): string;
  /** Opens the question; navigation, so a started exam's edit guard lets it through. */
  onSelect(id: string): void;
};

/** The paper as one bar in paper order, each question as wide as its score, with each type's total under it when types mix. */
export function PaperTiles({ tiles, label, sums = true, groupLabel, issueLabel, onSelect }: PaperTilesProps) {
  const groups = scoreByGroup(tiles);
  return (
    <div className={styles.paper}>
      <ol className={styles.bar} aria-label={label}>
        {tiles.map((tile) => {
          const flagged = tile.issues.length > 0;
          const detail = flagged ? tile.issues.map(issueLabel).join("、") : `${groupLabel(tile.group)} · ${formatScoreCompact(tile.score)} 分`;
          return (
            <li key={tile.id} style={{ "--weight": Math.max(tile.score, 1) } as CSSProperties}>
              <button type="button" data-navigation="" className={styles.segment} aria-label={`${tile.label} ${detail}`} title={detail}
                data-issue={flagged || undefined} data-uncounted={!tile.counted || undefined} onClick={() => onSelect(tile.id)}>
                {tile.label}
              </button>
            </li>
          );
        })}
      </ol>
      {sums && groups.length > 1 && (
        <ul className={styles.groups}>
          {groups.map((group) => (
            <li key={group.group}>{groupLabel(group.group)} {formatScoreCompact(group.score)} 分</li>
          ))}
        </ul>
      )}
    </div>
  );
}
