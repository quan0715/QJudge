import type { Meta, StoryObj } from "@storybook/react";
import {
  PageTitle,
  SectionTitle,
  TimeDisplay,
} from "./index";

const meta: Meta = {
  title: "Dashboard/Typography",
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

export const Times: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "2rem", alignItems: "center" }}>
      <TimeDisplay variant="countdown" value="01:23:45" label="剩餘時間" />
      <TimeDisplay variant="header" value="14:05" />
    </div>
  ),
};
