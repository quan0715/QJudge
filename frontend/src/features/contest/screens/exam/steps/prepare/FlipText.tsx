import { useState, type CSSProperties } from "react";
import styles from "./ScheduleEditor.module.scss";

/**
 * Figures that turn over like a split-flap board when they change: each changed character flips from the old one
 * to the new, one after another; characters that stay the same stay still. The flaps are drawn from attributes,
 * so the element's text is always just the current text.
 */
export function FlipText({ text }: { text: string }) {
  const [shown, setShown] = useState({ text, previous: text, turn: 0 });
  if (shown.text !== text) setShown({ text, previous: shown.text, turn: shown.turn + 1 });
  const previous = [...shown.previous];
  let order = 0;
  return (
    <span className={styles.flip}>
      {[...text].map((char, index) => {
        const turning = shown.turn > 0 && previous[index] !== char;
        return turning ? (
          <span key={`${index}-${shown.turn}`} className={styles.flipCell} data-old={previous[index] ?? ""} data-new={char}
            style={{ "--order": order++ } as CSSProperties}>{char}</span>
        ) : <span key={index} className={styles.flipCell}>{char}</span>;
      })}
    </span>
  );
}
