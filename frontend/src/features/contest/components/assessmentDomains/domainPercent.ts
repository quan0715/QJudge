export const percent = (value: number | null | undefined) =>
  value == null ? "—" : Math.round(value * 1000) / 10 + "%";
