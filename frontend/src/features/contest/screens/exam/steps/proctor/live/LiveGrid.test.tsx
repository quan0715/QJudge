import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { LiveGrid } from "./LiveGrid";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const ids = ["a", "b", "c", "d", "e"];
const roster = ids.map((id) => ({ userId: id, username: id, displayName: id.toUpperCase(), violationCount: 0 }) as ContestParticipant);
const snapshot: LiveTargetSnapshot = { observedAt: null, stale: false,
  targets: ids.map((id) => ({ userId: id, identity: "id-" + id, sources: ["screen_share"] })) };
afterEach(() => vi.clearAllMocks());

function show(page: number, onFocus = vi.fn(), transport = { selectTargets: vi.fn(), bindTargetVideo: vi.fn() } as unknown as LiveTransport) {
  const view = render(<LiveGrid roster={roster} snapshot={snapshot} transport={transport} state="connected" layout={{ columns: 2, rows: 2, perPage: 4 }}
    page={page} onPage={vi.fn()} onFocus={onFocus} />);
  return { ...view, transport, onFocus };
}

it("shows one page of sharing students and focuses one on click", () => {
  const { onFocus } = show(0);
  const windows = screen.getAllByRole("button", { name: "examWorkspace.proctor.live.open" });
  expect(windows).toHaveLength(4);
  fireEvent.click(windows[0]);
  expect(onFocus).toHaveBeenCalledWith("a");
});

it("subscribes only the students on the page", () => {
  const { transport, rerender } = show(0);
  expect((transport.selectTargets as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toHaveLength(4);
  rerender(<LiveGrid roster={roster} snapshot={snapshot} transport={transport} state="connected" layout={{ columns: 2, rows: 2, perPage: 4 }}
    page={1} onPage={vi.fn()} onFocus={vi.fn()} />);
  expect((transport.selectTargets as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toEqual([{ identity: "id-e", sources: ["screen_share"] }]);
});
