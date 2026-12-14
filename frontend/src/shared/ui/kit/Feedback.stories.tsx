import type { Meta, StoryObj } from "@storybook/react-vite";
import { Notice } from "./Notice";
import { Spinner } from "./Spinner";
import { StatusIndicator } from "./StatusIndicator";

const meta = {
  title: "Shared/UI/Kit/Feedback",
  component: Notice,
  args: { title: "試卷尚未發布", description: "發布後，學生就能查看考試資訊。", tone: "warning" },
  argTypes: { tone: { control: "radio", options: ["accent", "success", "warning", "danger"] } },
} satisfies Meta<typeof Notice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InlineNotice: Story = {};
export const Saving: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16 }}>
      <Spinner label="儲存中…" />
      <StatusIndicator tone="success">已儲存</StatusIndicator>
      <StatusIndicator tone="danger">儲存失敗</StatusIndicator>
      <Spinner size="lg" label="載入題庫" />
    </div>
  ),
};
