import { describe, expect, it } from "vitest";

import {
  getProjectionTokenRefreshDelayMs,
  type ProjectionTokenState,
} from "./lib/projectionTokenRefresh";

function token(expiresAt: string, refreshAfterSeconds = 300) {
  return {
    purpose: "check_in",
    token: "token",
    manualCode: "123456",
    qrValue: "qj-att:v2:token",
    refreshAfterSeconds,
    expiresInSeconds: refreshAfterSeconds,
    expiresAt,
  } satisfies ProjectionTokenState;
}

describe("getProjectionTokenRefreshDelayMs", () => {
  it("uses the server refresh interval when the token has enough lifetime left", () => {
    const now = Date.parse("2026-06-10T02:04:00.000Z");
    expect(getProjectionTokenRefreshDelayMs(token("2026-06-10T02:10:00Z"), now)).toBe(300_000);
    expect(getProjectionTokenRefreshDelayMs(token("2026-06-10T02:04:05Z"), now)).toBe(5_000);
    expect(getProjectionTokenRefreshDelayMs(token("2026-06-10T02:03:00Z"), now)).toBe(1_000);
  });
});
