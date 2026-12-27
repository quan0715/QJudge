import type { Meta, StoryObj } from "@storybook/react-vite";
import { IconButton } from "@popcornt/ui";
import { ThinkingPen } from "./ThinkingPen";

const meta = {
  title: "Shared/UI/ThinkingPen",
  component: ThinkingPen,
  parameters: { layout: "centered" },
  args: { size: 40 },
  decorators: [(Story) => <div data-theme="dark" style={{ background: "var(--qj-surface)", color: "var(--qj-text)" }}><Story /></div>],
} satisfies Meta<typeof ThinkingPen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chat: Story = {};

export const Navbar: Story = {
  args: { size: 32 },
  render: (args) => (
    <IconButton kind="ghost" size="lg" tooltipSide="bottom" label="AI 助教 · 處理中" aria-busy="true">
      <ThinkingPen {...args} />
    </IconButton>
  ),
};

export const LightNavbar: Story = {
  ...Navbar,
  decorators: [(Story) => <div data-theme="light" style={{ background: "var(--qj-surface)", color: "var(--qj-text)" }}><Story /></div>],
};
