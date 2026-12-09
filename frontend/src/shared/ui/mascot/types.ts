export type MascotMood =
  | "daze"
  | "blank"
  | "listening"
  | "thinking"
  | "happy"
  | "sleepy";

export type MascotMode =
  | "studio"
  | "panel"
  | "dock"
  | "sidebar"
  | "composer"
  | "avatar";

export type MouthStyle = "flat" | "none";

export interface MascotTuning {
  headTiltDeg: number;
  earAsymmetry: number;
  eyeSpacing: number;
  mouthStyle: MouthStyle;
}

export const DEFAULT_TUNING: MascotTuning = {
  headTiltDeg: 4,
  earAsymmetry: 0.45,
  eyeSpacing: 0.23,
  mouthStyle: "flat",
};
