import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import "@/i18n";
import "@/shared/ui/kit/tokens.scss";
import type { ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { LiveGrid } from "./LiveGrid";
import { LiveWindow } from "./LiveWindow";
import { gridLayout } from "./liveWorkbenchModel";

const NAMES = ["王小明", "李大華", "陳怡君", "林志豪", "張雅婷", "黃柏翰", "吳佳穎", "劉冠廷", "蔡宜蓁", "鄭宇翔", "許庭瑜", "謝承恩"];

/** A drawn stand-in for a student's screen: an exam page with their name, so the windows look lived in. */
function fakeScreen(name: string, seed: number): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 800;
  const context = canvas.getContext("2d")!;
  const draw = (tick: number) => {
    context.fillStyle = "#f4f4f4";
    context.fillRect(0, 0, 1280, 800);
    context.fillStyle = "#161616";
    context.fillRect(0, 0, 1280, 56);
    context.fillStyle = "#fff";
    context.font = "24px sans-serif";
    context.fillText("QJudge · 期中考 — " + name, 32, 36);
    context.fillStyle = "#fff";
    context.fillRect(48, 96, 760, 660);
    context.fillStyle = "#c6c6c6";
    for (let line = 0; line < 14; line += 1) context.fillRect(88, 140 + line * 40, 240 + ((line * 97 + seed * 53) % 440), 14);
    context.fillStyle = "#0f62fe";
    context.fillRect(88, 140 + ((tick + seed) % 14) * 40 - 8, 4, 30);
    context.fillStyle = "#fff";
    context.fillRect(848, 96, 384, 660);
    context.fillStyle = "#e0e0e0";
    for (let cell = 0; cell < 20; cell += 1) context.fillRect(880 + (cell % 5) * 64, 140 + Math.floor(cell / 5) * 64, 48, 48);
  };
  let tick = 0;
  draw(tick);
  window.setInterval(() => draw((tick += 1)), 700);
  return canvas.captureStream(4);
}

function fakeWebcam(seed: number): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const context = canvas.getContext("2d")!;
  context.fillStyle = ["#4d5358", "#525f6b", "#5a5148"][seed % 3];
  context.fillRect(0, 0, 320, 240);
  context.fillStyle = "#c1a38a";
  context.beginPath();
  context.arc(160, 100, 46, 0, Math.PI * 2);
  context.fill();
  context.fillRect(96, 160, 128, 80);
  return canvas.captureStream(1);
}

const people = (count: number, extra: (index: number) => Partial<ContestParticipant> = () => ({})) =>
  NAMES.slice(0, count).map((name, index) => ({
    userId: String(index + 1), username: "s" + (index + 1), displayName: name, violationCount: 0,
    examStatus: "in_progress", connectionStatus: "live", ...extra(index),
  }) as ContestParticipant);

/** Plays a drawn screen for everyone except the students listed as still on their way. */
function fakeTransport(names: Map<string, string>, waiting: Set<string>): LiveTransport {
  return {
    selectTargets: () => undefined,
    bindTargetVideo: (identity: string, source: string, element: HTMLVideoElement | null) => {
      if (!element || waiting.has(identity)) return;
      const seed = Number(identity.replace("id-", ""));
      element.srcObject = source === "webcam" ? fakeWebcam(seed) : fakeScreen(names.get(identity) ?? "", seed);
    },
  } as unknown as LiveTransport;
}

function GridDemo({ count, waiting = [], flagged = [] }: { count: number; waiting?: string[]; flagged?: string[] }) {
  const roster = people(count, (index) => ({ violationCount: flagged.includes(String(index + 1)) ? 2 : 0 }));
  const snapshot: LiveTargetSnapshot = { observedAt: null, stale: false, targets: roster.map((row, index) => ({
    userId: row.userId, identity: "id-" + row.userId, sources: index % 3 === 2 ? ["screen_share"] : ["screen_share", "webcam"],
  })) };
  const [transport] = useState(() => fakeTransport(new Map(roster.map((row) => ["id-" + row.userId, row.displayName ?? row.username])),
    new Set(waiting.map((id) => "id-" + id))));
  const [page, setPage] = useState(0);
  return <div style={{ height: "100vh" }}>
    <LiveGrid roster={roster} snapshot={snapshot} transport={transport} state="connected" layout={gridLayout(count, window.innerWidth, window.innerHeight - 44)}
      page={page} onPage={setPage} onFocus={() => undefined} />
  </div>;
}

const meta: Meta = {
  title: "Contest/Proctor/LiveWorkbench",
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj;

export const FewScreens: Story = { render: () => <GridDemo count={6} waiting={["3"]} flagged={["2"]} /> };

export const ManyScreens: Story = { render: () => <GridDemo count={36} waiting={["5", "9"]} flagged={["2", "7"]} /> };

/** The three pictures that stand in for a missing screen. */
export const SignalStates: Story = {
  render: () => {
    const [student] = people(1);
    const target = { userId: "1", identity: "id-1", sources: ["screen_share" as const] };
    const quiet = { selectTargets: () => undefined, bindTargetVideo: () => undefined } as unknown as LiveTransport;
    return <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, padding: 12, height: "50vh", background: "var(--qj-surface-muted)" }}>
      <LiveWindow participant={{ ...student, connectionStatus: "online" }} transport={quiet} state="connected" variant="tile" />
      <LiveWindow participant={student} target={target} transport={quiet} state="connecting" variant="tile" />
      <LiveWindow participant={{ ...student, connectionStatus: "offline" }} transport={quiet} state="connected" variant="tile" />
    </div>;
  },
};
