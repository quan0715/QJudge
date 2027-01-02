import { DateTimeRangePicker as SharedDateTimeRangePicker, type DateTimeRangePickerProps } from "@popcornt/ui";

export type { DateTimeRangePickerProps };

/** A new schedule uses the exam's default length. Once a multi-day window is
 * set, its saved length drives moves. If shortening it to the first day would
 * put the end before the start, keep Edu's one-hour correction. */
export function DateTimeRangePicker(props: DateTimeRangePickerProps) {
  const { start, end, defaultDuration } = props;
  const spansDays = start && end.slice(0, 10) > start.slice(0, 10);
  return <SharedDateTimeRangePicker {...props} defaultDuration={spansDays ? 60 : defaultDuration} />;
}
