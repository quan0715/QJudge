import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { terminalCommand } from "@/infrastructure/api/repositories/problem.repository";
import { useProgramTerminal } from "./useProgramTerminal";

vi.mock("@/infrastructure/api/repositories/problem.repository", () => ({ terminalCommand: vi.fn() }));
const api = vi.mocked(terminalCommand);
const running = { session: "s", status: "running", output: "a = " } as const;

beforeEach(() => { vi.useFakeTimers(); api.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

it("sends lines to the same program and stops polling after it exits", async () => {
  api.mockResolvedValueOnce(running)
    .mockResolvedValueOnce({ ...running, output: "a = 8\nb = " })
    .mockResolvedValueOnce({ ...running, output: "a = 8\nb = 9\n17", status: "finished" });
  const { result } = renderHook(() => useProgramTerminal("p", "c"));
  await act(async () => { result.current.start("cpp", "code"); });
  expect(result.current.snapshot?.output).toBe("a = ");
  await act(async () => { result.current.send("8"); });
  expect(result.current.snapshot?.output).toContain("b = ");
  await act(async () => { result.current.send("9"); });
  expect(result.current.snapshot?.output).toContain("17");
  expect(result.current.active).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(api.mock.calls).toEqual([
    ["p", "c", { action: "start", language: "cpp", code: "code" }],
    ["p", "c", { action: "input", session: "s", line: "8" }],
    ["p", "c", { action: "input", session: "s", line: "9" }],
  ]);
});

it("ends a session whose start response arrives after the student switches problems", async () => {
  let finish!: () => void;
  api.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(running); }))
    .mockResolvedValue({ ...running, status: "stopped" });
  const { result, unmount } = renderHook(() => useProgramTerminal("p", "c"));
  act(() => { result.current.start("cpp", "code"); });
  unmount();
  await act(async () => { finish(); });
  expect(api).toHaveBeenLastCalledWith("p", "c", { action: "stop", session: "s" });
});

it("stops on lock and cannot send input after unlocking until the next run", async () => {
  api.mockResolvedValue(running);
  const { result, rerender } = renderHook(disabled => useProgramTerminal("p", "c", disabled), { initialProps: false });
  await act(async () => { result.current.start("cpp", "code"); });
  rerender(true);
  rerender(false);
  expect(api).toHaveBeenLastCalledWith("p", "c", { action: "stop", session: "s" });
  expect(result.current.active).toBe(false);
  expect(result.current.send("9")).toBe(false);
});

it("reports admission limits without retrying or submitting", async () => {
  api.mockRejectedValueOnce({ status: 429 });
  const { result } = renderHook(() => useProgramTerminal("p", "c"));
  await act(async () => { result.current.start("cpp", "code"); });
  expect(result.current.snapshot?.status).toBe("busy");
  expect(result.current.active).toBe(false);
  expect(api).toHaveBeenCalledTimes(1);
});
