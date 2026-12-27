import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopilotProvider } from "@copilot";
import { MemoryCopilotModelCatalog, MemoryCopilotTransport } from "@copilot/testing";
import "@/i18n";
import { ArtifactPanelProvider } from "../../../contexts/ArtifactPanelProvider";
import { QJudgeChatPanel, type QJudgeChatPanelProps } from "../QJudgeChatPanel";

const catalog = new MemoryCopilotModelCatalog([
  { id: "preview", displayName: "本機預覽", isDefault: true },
]);

class PreviewTransport extends MemoryCopilotTransport {
  override subscribeRun(...args: Parameters<MemoryCopilotTransport["subscribeRun"]>) {
    const subscription = super.subscribeRun(...args);
    const [{ id: runId, sessionId }] = args;
    const timer = setTimeout(() => {
      if (subscription.closed) return;
      this.emit(runId, {
        type: "text-delta",
        runId,
        sessionId,
        sequence: 1,
        messageId: `run-${runId}-assistant`,
        delta: "已收到訊息。這是 Storybook 的本機模擬回覆。",
      });
      this.emit(runId, { type: "run-status", runId, sessionId, sequence: 2, status: "completed" });
    }, 450);
    return {
      get closed() {
        return subscription.closed;
      },
      close() {
        clearTimeout(timer);
        subscription.close();
      },
    };
  }
}

function Preview({ mode, docked }: QJudgeChatPanelProps) {
  const [transport] = useState(() => new PreviewTransport());
  return (
    <div style={{ width: mode === "sidebar" ? "min(100%, 380px)" : "100%", height: "100dvh" }}>
      <CopilotProvider transport={transport} modelCatalog={catalog} initialSession="create">
        <ArtifactPanelProvider>
          <QJudgeChatPanel mode={mode} docked={docked} />
        </ArtifactPanelProvider>
      </CopilotProvider>
    </div>
  );
}

const meta = {
  title: "Copilot/Panel",
  component: QJudgeChatPanel,
  render: (args) => <Preview {...args} />,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof QJudgeChatPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FullPage: Story = { args: { mode: "full" } };
export const Sidebar: Story = { args: { mode: "sidebar", docked: true } };
