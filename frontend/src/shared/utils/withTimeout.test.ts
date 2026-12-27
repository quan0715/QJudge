import { afterEach, expect, it, vi } from "vitest";
import { withTimeout } from "./withTimeout";

afterEach(() => {
  vi.useRealTimers();
});

it("clears the deadline on both success and failure", async () => {
  vi.useFakeTimers();
  await expect(withTimeout(Promise.resolve(42), 100, "expired")).resolves.toBe(42);
  expect(vi.getTimerCount()).toBe(0);
  const error = new Error("permission denied");
  await expect(withTimeout(Promise.reject(error), 100, "expired")).rejects.toBe(error);
  expect(vi.getTimerCount()).toBe(0);
});

it("rejects an unresponsive check at its own deadline", async () => {
  vi.useFakeTimers();
  const check = withTimeout(new Promise<never>(() => {}), 100, "expired");
  const rejected = expect(check).rejects.toThrow("expired");
  await vi.advanceTimersByTimeAsync(100);
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
});
