import type { Meta, StoryObj } from "@storybook/react-vite";
import { AcrBadge } from "./AcrBadge";

const meta = {
  title: "Shared/UI/Tag/AcrBadge",
  component: AcrBadge,
  args: { value: 65, label: "通過率" },
  argTypes: { value: { control: { type: "number", min: 0, max: 100 } } },
} satisfies Meta<typeof AcrBadge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const AllRanges: Story = {
  render: ({ label }) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {[0, 25, 50, 85, 100].map((value) => <AcrBadge key={value} label={label} value={value} />)}
    </div>
  ),
};
