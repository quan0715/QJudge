import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  PageTitle,
  SectionTitle,
} from "./index";

const meta: Meta = {
  title: "Shared/UI/Dashboard/Typography",
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj;

export const Headings: Story = {
  render: () => (
    <div style={{ display: "grid", gap: "1rem" }}>
      <PageTitle>2026 春季程式競賽</PageTitle>
      <SectionTitle>參賽進度</SectionTitle>
    </div>
  ),
};
