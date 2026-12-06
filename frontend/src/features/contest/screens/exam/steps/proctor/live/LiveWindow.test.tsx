import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTarget } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { LiveWindow } from "./LiveWindow";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const student = (extra = {}) => ({ userId: "7", username: "u7", displayName: "王小明", violationCount: 0, ...extra }) as ContestParticipant;
const target: LiveTarget = { userId: "7", identity: "id-7", sources: ["screen_share", "webcam"] };
const transport = () => ({ bindTargetVideo: vi.fn() }) as unknown as LiveTransport;
afterEach(() => vi.clearAllMocks());

it("binds the screen of a sharing student", () => {
  const live = transport();
  render(<LiveWindow participant={student()} target={target} transport={live} state="connected" variant="tile" />);
  expect(live.bindTargetVideo).toHaveBeenCalledWith("id-7", "screen_share", expect.any(HTMLVideoElement));
  expect(live.bindTargetVideo).toHaveBeenCalledWith("id-7", "webcam", expect.any(HTMLVideoElement));
});

it("draws no video for the student shown on the stage", () => {
  const live = transport();
  const { container } = render(<LiveWindow participant={student()} target={target} transport={live} state="connected"
    variant="thumb" selected onOpen={vi.fn()} />);
  expect(container.querySelector("video")).toBeNull();
  expect(screen.getByRole("button", { name: "examWorkspace.proctor.live.open" })).toHaveAttribute("aria-pressed", "true");
  expect(live.bindTargetVideo).not.toHaveBeenCalled();
});

it("flags violations with an icon and words", () => {
  render(<LiveWindow participant={student({ violationCount: 2 })} target={target} transport={transport()} state="connected" variant="tile" />);
  expect(screen.getByText("proctoringPanel.violationCount")).toBeVisible();
});

it("opens the student when clicked", () => {
  const onOpen = vi.fn();
  render(<LiveWindow participant={student()} target={target} transport={transport()} state="connected" variant="tile" onOpen={onOpen} />);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.proctor.live.open" }));
  expect(onOpen).toHaveBeenCalledWith("7");
});

it("shows a picture instead of words when the student shares no screen", () => {
  render(<LiveWindow participant={student({ connectionStatus: "online" })} transport={transport()} state="connected" variant="tile" />);
  expect(screen.getByRole("img", { name: "proctoringPanel.noScreen" })).toBeVisible();
  expect(screen.queryByText("proctoringPanel.noScreen")).toBeNull();
});

it("shows the connecting picture while the screen is on its way", () => {
  render(<LiveWindow participant={student()} target={target} transport={transport()} state="connecting" variant="tile" />);
  expect(screen.getByRole("img", { name: "action.loading" })).toBeVisible();
});

it("shows the signal-lost picture when the student has dropped off", () => {
  render(<LiveWindow participant={student({ connectionStatus: "offline" })} transport={transport()} state="connected" variant="thumb" />);
  expect(screen.getByRole("img", { name: "examWorkspace.proctor.live.signalLost" })).toBeVisible();
});

it("shows the signal-lost picture while the connection is being restored", () => {
  render(<LiveWindow participant={student()} target={target} transport={transport()} state="reconnecting" variant="stage" />);
  expect(screen.getByRole("img", { name: "examWorkspace.proctor.live.signalLost" })).toBeVisible();
});
