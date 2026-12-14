import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopilotProvider } from "../../react/CopilotProvider";
// The testing barrel also loads Vitest's transport contract.
import { MemoryCopilotTransport } from "../../testing/memoryCopilotTransport";
import { CopilotEmbedShell } from "../CopilotEmbedShell";
import { CopilotFullPageShell } from "../CopilotFullPageShell";

const meta = {
  title: "Copilot/Shells",
  component: CopilotFullPageShell,
  decorators: [
    (Story) => (
      <CopilotProvider transport={new MemoryCopilotTransport()} initialSession="create">
        <Story />
      </CopilotProvider>
    ),
  ],
} satisfies Meta<typeof CopilotFullPageShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FullPage: Story = { args: { history: "hidden" } };
export const FullPageSidebar: Story = { args: { history: "sidebar" } };
export const EmbedCompact: Story = {
  render: () => (
    <div style={{ height: 360, width: 320 }}>
      <CopilotEmbedShell />
    </div>
  ),
};
