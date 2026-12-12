import { useTranslation } from "react-i18next";
import styles from "./TestResultDiff.module.scss";

export interface TestResultDiffProps {
  actual: string;
  expected: string;
  maxLines?: number;
  showLineNumbers?: boolean;
}

const visible = (text: string) => text.replace(/ /g, "·").replace(/\t/g, "→   ").replace(/\r/g, "↵");

// Keep common prefixes and suffixes unmarked. Compare code points so an emoji stays intact.
function difference(value: string | undefined, other: string | undefined, empty: string, missing: string) {
  if (value == null) return <span className={styles.missing}>{missing}</span>;
  if (!value) return <mark>{empty}</mark>;
  const chars = Array.from(value);
  const peer = Array.from(other ?? "");
  const limit = Math.min(chars.length, peer.length);
  let start = 0;
  let end = 0;
  while (start < limit && chars[start] === peer[start]) start++;
  while (end < limit - start && chars[chars.length - 1 - end] === peer[peer.length - 1 - end]) end++;
  const changed = chars.slice(start, chars.length - end).join("");
  return (
    <>
      {visible(chars.slice(0, start).join(""))}
      {changed && <mark>{visible(changed)}</mark>}
      {visible(chars.slice(chars.length - end).join(""))}
    </>
  );
}

export function TestResultDiff({ actual, expected, maxLines = 100, showLineNumbers = true }: TestResultDiffProps) {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  const left = expected.split("\n");
  const right = actual.split("\n");
  const lines: number[] = [];
  let omitted = 0;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    if (lines.length < maxLines) lines.push(i);
    else omitted++;
  }
  if (!lines.length && !omitted) return null;
  const title = t("comparison", "輸出比較");
  const empty = t("emptyValue", "（空白）");
  const missing = t("missingLine", "未提供此行");
  return (
    <section role="group" aria-label={title} className={styles.comparison}>
      <h4>{title}</h4>
      <div className={styles.grid} data-numbered={showLineNumbers || undefined}>
        <div className={styles.labels}>
          {showLineNumbers && <span>{t("line", "行號")}</span>}
          <span>{t("expected", "預期輸出")}</span>
          <span>{t("actual", "你的輸出")}</span>
        </div>
        {lines.map(i => (
          <div className={styles.row} key={i}>
            {showLineNumbers && <span>{i + 1}</span>}
            <code>{difference(left[i], right[i], empty, missing)}</code>
            <code>{difference(right[i], left[i], empty, missing)}</code>
          </div>
        ))}
      </div>
      {omitted > 0 && <p>{t("moreDifferences", "另有 {{count}} 行不同", { count: omitted })}</p>}
    </section>
  );
}

export default TestResultDiff;
