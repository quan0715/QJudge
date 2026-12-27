import { memo, useEffect, useState } from "react";
import { useMediaQuery } from "@/shared/hooks";
import { QSlumpMascot, type MascotMood } from "@/shared/ui/mascot";
import portrait from "@/assets/xiaomi.png";
import listening from "@/assets/xiaomi-listening.png";
import working from "@/assets/xiaomi-working.png";
import review from "@/assets/xiaomi-review.png";
import styles from "./Xiaomi.module.scss";

export type XiaomiMood = MascotMood | "review";

const portraits: Partial<Record<MascotMood, string>> = { thinking: working, listening, happy: review };
const tuning = { headTiltDeg: 7, earAsymmetry: 0.4, eyeSpacing: 0.373, mouthStyle: "none" } as const;

export const Xiaomi = memo(function Xiaomi({ mood }: { mood: XiaomiMood }) {
  // Acknowledge a new proposal once, then rest while the teacher reads.
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [settled, setSettled] = useState(false);
  if (mood !== "review" && settled) setSettled(false);
  useEffect(() => {
    if (mood !== "review" || reducedMotion) return;
    const timer = window.setTimeout(() => setSettled(true), 1800);
    return () => window.clearTimeout(timer);
  }, [mood, reducedMotion]);
  const pose = mood === "review" ? (settled || reducedMotion ? "daze" : "happy") : mood;
  const image = portraits[pose] ?? portrait;
  const still = <img className={styles.portrait} src={image} alt="" />;
  return (
    <span className={styles.mascot} data-mood={mood} aria-hidden="true">
      {reducedMotion ? still : (
        <QSlumpMascot
          mode="panel"
          golden
          tuning={tuning}
          mood={pose}
          lookingDown={mood === "listening"}
          draggableSpin
          fallback={still}
        />
      )}
    </span>
  );
});
