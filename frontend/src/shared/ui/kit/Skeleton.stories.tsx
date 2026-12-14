import type { Meta, StoryObj } from "@storybook/react-vite";
import { SkeletonBlock, SkeletonLine, SkeletonParagraph } from "./Skeleton";

const meta = {
  title: "Shared/UI/Kit/Skeleton",
  component: SkeletonParagraph,
  tags: ["autodocs"],
  decorators: [(Story) => (
    <div style={{ maxWidth: 480, background: "var(--qj-surface)", padding: 16 }}>
      <Story />
    </div>
  )],
  argTypes: { lines: { control: { type: "range", min: 1, max: 8 } } },
  args: { lines: 3 },
} satisfies Meta<typeof SkeletonParagraph>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Paragraph: Story = {};
export const Message: Story = {
  render: (args) => (
    <div style={{ display: "flex", gap: 12 }}>
      <SkeletonBlock shape="circle" width={36} height={36} />
      <div style={{ display: "grid", gap: 12, flex: 1 }}>
        <SkeletonLine width="7rem" />
        <SkeletonParagraph {...args} />
      </div>
    </div>
  ),
};
