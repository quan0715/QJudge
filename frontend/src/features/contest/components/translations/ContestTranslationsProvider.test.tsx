import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContestTranslationsProvider } from "./ContestTranslationsProvider";
import { useContestTranslations } from "./ContestTranslations";

const api = vi.hoisted(() => ({
  getContestTranslations: vi.fn(), startContestTranslations: vi.fn(), saveContestTranslation: vi.fn(),
  toast: vi.fn(), t: (key: string) => key,
}));
vi.mock("@/infrastructure/api/repositories", () => api);
vi.mock("@/shared/contexts", () => ({ useToast: () => ({ showToast: api.toast }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: api.t }), initReactI18next: { type: "3rdParty", init: () => {} } }));

const data = (id: string, status = "idle") => ({
  can_edit: true, questions: [{ id, versions: [{ language: "en", status }] }],
});
function Current() {
  return <output>{useContestTranslations()?.state?.questions[0]?.id ?? "pending"}</output>;
}
const editor = (id: string) => <ContestTranslationsProvider contestId={id}><Current /></ContestTranslationsProvider>;
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
});
afterEach(() => { vi.useRealTimers(); });

it("reports a failed initial read, keeps the last good snapshot on later failures and never starts translation", async () => {
  api.getContestTranslations.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(data("translated")).mockRejectedValue(new Error());
  render(editor("a"));
  await tick(0);
  expect(api.toast).toHaveBeenCalledTimes(1);
  await tick(20000);
  await tick(20000);
  expect(screen.getByText("translated")).toBeTruthy();
  expect(api.toast).toHaveBeenCalledTimes(1);
  expect(api.startContestTranslations).not.toHaveBeenCalled();
});

it("lets a slow active poll finish and returns to the idle cadence", async () => {
  let finish!: (value: ReturnType<typeof data>) => void;
  api.getContestTranslations.mockResolvedValueOnce(data("one", "running"))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValue(data("three"));
  render(editor("a"));
  await tick(0);
  await tick(1000);
  await tick(3000);
  expect(api.getContestTranslations).toHaveBeenCalledTimes(2);
  await act(async () => finish(data("two")));
  await tick(19999);
  expect(screen.getByText("two")).toBeTruthy();
  await tick(1);
  expect(screen.getByText("three")).toBeTruthy();
});

it("aborts the previous editor read and ignores a late response even if the transport resolves", async () => {
  let finish!: (value: ReturnType<typeof data>) => void;
  api.getContestTranslations.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValue(data("new"));
  const { rerender, unmount } = render(editor("old"));
  const signal = api.getContestTranslations.mock.calls[0][1] as AbortSignal;
  rerender(editor("new"));
  expect(signal.aborted).toBe(true);
  await tick(0);
  await act(async () => finish(data("old")));
  expect(screen.getByText("new")).toBeTruthy();
  unmount();
  await tick(20000);
  expect(api.getContestTranslations).toHaveBeenCalledTimes(2);
});
