import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router-dom";
import "@/i18n";
import type { ContestDetail } from "@/core/entities/contest.entity";
import ContestContext, { type ContestContextType } from "@/features/contest/contexts/ContestValueContext";
import { ExamWorkspaceSlots } from "../../ExamWorkspaceSlots";
import { PrepareOverview } from "./PrepareOverview";
import type { PrepareTabKey } from "./prepareModel";
import { usePrepareSettings } from "./usePrepareSettings";

const contest = {
  id: "demo",
  name: "資料結構期中考",
  description: "範圍涵蓋陣列、堆疊與佇列。請在時間內完成所有題目。",
  contestType: "coding",
  status: "draft",
  startTime: "2027-01-06T01:00:00Z",
  endTime: "2027-01-06T03:00:00Z",
  attendancePhotoPolicy: "room",
  permissions: { canEditContest: true, canChangeTiming: true, canToggleStatus: true },
  problems: ["區間總和", "括號配對", "循環佇列", "連續子陣列最大和"].map((title, index) => ({
    id: String(index), label: "ABCD"[index], title, maxScore: 25,
    difficulty: ["easy", "medium", "medium", "hard"][index],
  })),
} as ContestDetail;

const context = { contest, refreshContest: async () => {} } as ContestContextType;

function Overview({ emphasis }: { emphasis: "primary" | "neutral" }) {
  const [tab, setTab] = useState<PrepareTabKey>("publish");
  const settings = usePrepareSettings(contest);
  return (
    <PrepareOverview contest={contest} paper={null} now={Date.parse("2026-12-14T01:00:00Z")}
      settings={settings} tab={tab} onTab={setTab} tabEmphasis={emphasis} />
  );
}

const meta = {
  title: "Contest/Exam/PrepareOverview",
  component: Overview,
  parameters: { layout: "fullscreen" },
  argTypes: { emphasis: { control: "radio", options: ["neutral", "primary"] } },
  decorators: [(Story) => (
    <MemoryRouter>
      <ContestContext.Provider value={context}>
        <ExamWorkspaceSlots.Provider value={{ actionHost: null, requestStep: () => {}, registerBeforeLeave: () => () => {} }}>
          <div style={{ background: "var(--qj-surface)", color: "var(--qj-text)", minHeight: "100dvh" }}>
            <Story />
          </div>
        </ExamWorkspaceSlots.Provider>
      </ContestContext.Provider>
    </MemoryRouter>
  )],
  beforeEach() {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname.endsWith("/audience-options/")) return Response.json([
        { id: 1, name: "林安", username: "112001" }, { id: 2, name: "陳樂", username: "112002" },
        { id: 3, name: "黃依晨", username: "112003" },
      ]);
      if (url.pathname.startsWith("/api/v1/")) return Response.json({});
      return original(input, init);
    };
    return () => { window.fetch = original; };
  },
} satisfies Meta<typeof Overview>;
export default meta;

export const Neutral: StoryObj<typeof meta> = { args: { emphasis: "neutral" } };
export const Primary: StoryObj<typeof meta> = { args: { emphasis: "primary" } };
