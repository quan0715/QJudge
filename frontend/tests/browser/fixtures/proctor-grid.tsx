import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Theme } from "@carbon/react";
import { MemoryRouter } from "react-router-dom";
import { ContestAdminProvider } from "@/features/contest/contexts";
import { ToastProvider } from "@/shared/contexts/ToastContext";
import StudentDrawer from "@/features/contest/screens/exam/students/StudentDrawer";
import { LiveWorkbench } from "@/features/contest/screens/exam/steps/proctor/live/LiveWorkbench";
import { buildProctorOverview } from "@/features/contest/screens/exam/steps/proctor/proctorModel";
import "@/i18n";
import "@/styles/globals.scss";
import "@/shared/ui/kit/tokens.scss";
import type { ContestDetail, ContestParticipant } from "@/core/entities/contest.entity";
import type { LiveSource } from "@/core/entities/liveMonitoring.entity";
import type { LiveTransport } from "@/infrastructure/realtime/livekitTransport";
import { LiveGrid } from "@/features/contest/screens/exam/steps/proctor/live/LiveGrid";
import { screenRoster } from "@/features/contest/screens/exam/steps/proctor/live/liveWorkbenchModel";
import type { LiveTargetSnapshot } from "@/core/entities/liveMonitoring.entity";

// Synthetic tracks exercise actual video playback and Carbon layout without a server.
const streams = new Map<LiveSource, MediaStream>();
for (const source of ["screen_share", "webcam"] as const) {
  const canvas = document.createElement("canvas");
  canvas.width = source === "webcam" ? 320 : 1280;
  canvas.height = source === "webcam" ? 240 : 720;
  const context = canvas.getContext("2d")!;
  const draw = () => {
    context.fillStyle = source === "webcam" ? "#165c44" : "#16365c";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "white";
    context.font = "24px sans-serif";
    context.fillText(source, 24, 48);
  };
  draw();
  streams.set(source, canvas.captureStream(5));
  window.setInterval(draw, 200);
}
const transport: LiveTransport = {
  connect: async () => {}, publishSources: async () => {}, close: async () => {},
  selectTarget: () => {}, selectTargets: () => {}, bindVideo: () => {}, onState: () => () => {},
  bindTargetVideo: (_identity, source, element) => {
    if (element) element.srcObject = streams.get(source)!;
  },
};
const participants = Array.from({ length: 14 }, (_, index) => ({
  userId: String(index), username: `Student ${String(index).padStart(2, "0")}`,
  displayName: `Student ${String(index).padStart(2, "0")}`, violationCount: 0,
} as ContestParticipant));

// A synthetic exam in the live monitoring window.
const runningContest = {
  id: "fixtures",
  contestType: "coding",
  individualDurationMinutes: 180,
  startTime: new Date(Date.now() - 60_000).toISOString(),
  endTime: new Date(Date.now() + 24 * 3_600_000).toISOString(),
} as ContestDetail;

function Fixture() {
  const size = new URLSearchParams(location.search).get("size") === "9" ? 9 : 4;
  const [sharing, setSharing] = useState(true);
  const [page, setPage] = useState(0);
  const snapshot: LiveTargetSnapshot = { stale: false, observedAt: null,
    targets: sharing ? participants.slice(4).map(row => ({
      userId: row.userId, identity: row.userId, sources: ["screen_share", "webcam"],
    })) : [],
  };
  return <Theme theme="white">
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
      <Button onClick={() => setSharing(!sharing)}>Toggle sharing</Button>
      <LiveGrid roster={screenRoster(participants, snapshot)} snapshot={snapshot} transport={transport}
        state="connected" layout={size === 9 ? { columns: 3, rows: 3, perPage: 9 } : { columns: 2, rows: 2, perPage: 4 }} page={page} onPage={setPage} onFocus={() => {}} />
    </div>
  </Theme>;
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).has("panel") ? <MemoryRouter>
    <ToastProvider><ContestAdminProvider autoLoad={false}>
      <div style={{ height: "100dvh" }}>
        {new URLSearchParams(location.search).has("student") ? (
          <StudentDrawer classroomId="class" contest={runningContest} studentId="4" order={["4", "5"]}
            onSelect={() => {}} onClose={() => {}} />
        ) : <LiveWorkbench classroomId="class" contest={runningContest} participants={participants}
          overview={buildProctorOverview(runningContest, participants)} inExamWindow
          isRefreshing={false} onRefresh={async () => {}} onOpenAnswers={() => {}} />}
      </div>
    </ContestAdminProvider></ToastProvider>
  </MemoryRouter> : <Fixture />,
);
