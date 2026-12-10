import type { IssueKind, PaperTile } from "./prepareModel";
import styles from "./PaperTiles.module.scss";

type PaperTilesProps = {
  tiles: PaperTile[];
  label: string;
  groupLabel(key: string): string;
  issueLabel(kind: IssueKind): string;
  /** Opens the question; navigation, so a started exam's edit guard lets it through. */
  onSelect(id: string): void;
};

/** The paper as numbered tiles in paper order: each names its type and score, or what still needs fixing. */
export function PaperTiles({ tiles, label, groupLabel, issueLabel, onSelect }: PaperTilesProps) {
  return (
    <ol className={styles.tiles} aria-label={label}>
      {tiles.map((tile) => {
        const flagged = tile.issues.length > 0;
        return (
          <li key={tile.id}>
            <button type="button" data-navigation="" className={styles.tile} data-issue={flagged || undefined}
              data-uncounted={!tile.counted || undefined} onClick={() => onSelect(tile.id)}>
              <span className={styles.number}>{tile.label}</span>
              <span className={styles.detail}>
                {flagged ? tile.issues.map(issueLabel).join("、") : `${groupLabel(tile.group)} · ${tile.score} 分`}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
