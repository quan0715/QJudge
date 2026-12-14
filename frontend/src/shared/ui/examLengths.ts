export const PRESET_LENGTHS = [30, 60, 90, 120, 180] as const;

export function isPresetLength(minutes: number | null) {
  return PRESET_LENGTHS.some((preset) => preset === minutes);
}
