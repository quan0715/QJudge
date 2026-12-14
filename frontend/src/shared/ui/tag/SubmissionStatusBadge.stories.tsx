import type { Meta, StoryObj } from "@storybook/react-vite";
import { SubmissionStatusBadge } from "./SubmissionStatusBadge";
import "@/i18n";

const statuses = ["AC", "WA", "TLE", "MLE", "RE", "CE", "KR", "NS", "pending", "judging", "SE", "passed", "failed", "info"];

const meta = {
  title: "Shared/UI/Tag/SubmissionStatusBadge",
  component: SubmissionStatusBadge,
  args: { status: "AC" },
  argTypes: { status: { control: "select", options: statuses } },
} satisfies Meta<typeof SubmissionStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};
export const AllStatuses: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
      {statuses.map((status) => <SubmissionStatusBadge key={status} status={status} />)}
    </div>
  ),
};
