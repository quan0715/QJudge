/** Presentation helpers for backend-projected event metadata. */
import {
  AlertCircle,
  Chat,
  CheckmarkFilled,
  InformationFilled,
  Locked,
  ScanSearch,
  ShieldAlert,
  Time,
  View,
  WarningAltFilled,
} from "@popcornt/ui";

const humanizeEventType = (eventType: string): string =>
  eventType.replaceAll("_", " ");

type TranslateFn = (key: string, defaultValue: string) => unknown;

export const getEventTypeLabel = (
  t: TranslateFn,
  eventType: string,
): string => {
  const translated = String(t(`logs.eventTypes.${eventType}`, eventType));
  return translated !== eventType ? translated : humanizeEventType(eventType);
};

/** Keep the proctor's note verbatim. Only system locks encode an event type. */
export const getExamLockReason = (t: TranslateFn, reason?: string | null): string => {
  const note = reason?.trim();
  if (!note) return String(t("exam.noLockReason", "未提供原因"));
  const event = /^System lock: ([a-z0-9_]+)$/.exec(note);
  return event ? getEventTypeLabel(t, event[1]) : note;
};

export const getPriorityIcon = (priority: number) => {
  if (priority === 0) return WarningAltFilled;
  if (priority === 1) return ShieldAlert;
  if (priority === 2) return InformationFilled;
  return Time;
};

export const getEventTypeIcon = (eventType: string, priority: number) => {
  if (eventType.includes("screen_share")) return View;
  if (eventType.includes("webcam")) return ScanSearch;
  if (eventType.includes("mouse_leave")) return AlertCircle;
  if (eventType.includes("multi_display") || eventType.includes("multiple_displays"))
    return View;
  if (eventType.includes("restored") || eventType.includes("unlock"))
    return CheckmarkFilled;
  if (eventType.includes("lock")) return Locked;
  if (eventType.includes("ask_question") || eventType.includes("reply_question"))
    return Chat;
  return getPriorityIcon(priority);
};
