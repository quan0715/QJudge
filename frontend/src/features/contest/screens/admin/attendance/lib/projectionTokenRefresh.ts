import type { AttendanceQrToken } from "@/infrastructure/api/repositories/attendance.repository";

export type ProjectionTokenState = AttendanceQrToken;

export function getProjectionTokenRefreshDelayMs(token: ProjectionTokenState, now = Date.now()): number {
  const expiry = Date.parse(token.expiresAt) - now;
  const interval = (token.refreshAfterSeconds || 300) * 1000;
  return Math.max(1000, Number.isFinite(expiry) ? Math.min(interval, expiry) : interval);
}
