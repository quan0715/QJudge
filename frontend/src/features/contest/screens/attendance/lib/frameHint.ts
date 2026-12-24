export type FrameHintStatus =
  | "idle"
  | "detecting"
  | "valid"
  | "validating"
  | "error"
  | "photoReady"
  | "photoUnavailable";

export type FrameHintTokens = {
  outline: string;
  glow: string;
  pulse: boolean;
  shake: boolean;
};

export function getFrameHint(status: FrameHintStatus): FrameHintTokens {
  switch (status) {
    case "detecting":
      return {
        outline: "var(--qj-warning)",
        glow: "color-mix(in srgb, var(--qj-warning) 40%, transparent)",
        pulse: true,
        shake: false,
      };
    case "valid":
    case "photoReady":
      return {
        outline: "var(--qj-success)",
        glow: "color-mix(in srgb, var(--qj-success) 40%, transparent)",
        pulse: false,
        shake: false,
      };
    case "validating":
      return {
        outline: "var(--qj-brand)",
        glow: "color-mix(in srgb, var(--qj-brand) 40%, transparent)",
        pulse: true,
        shake: false,
      };
    case "error":
    case "photoUnavailable":
      return {
        outline: "var(--qj-danger)",
        glow: "color-mix(in srgb, var(--qj-danger) 40%, transparent)",
        pulse: false,
        shake: status === "error",
      };
    case "idle":
    default:
      return {
        outline: "var(--qj-border-strong)",
        glow: "transparent",
        pulse: false,
        shake: false,
      };
  }
}
