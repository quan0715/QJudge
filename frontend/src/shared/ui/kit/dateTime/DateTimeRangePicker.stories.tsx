import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { DateTimeRangePicker, type DateTimeRangePickerProps } from "./DateTimeRangePicker";

const meta = {
  title: "Shared/UI/Kit/DateTimeRangePicker",
  component: DateTimeRangePicker,
  tags: ["autodocs"],
  parameters: {
    docs: { description: { component: "作為老師，我想在建立考試與管理頁用同樣的操作調整起訖時間。固定時段移動開始時間會保留時長，結束選單可跨日。彈性時段會盡量保留原截止時間。結束時間必須晚於開始時間。" } },
  },
  argTypes: { preserve: { control: "radio", options: ["duration", "end"] } },
  args: {
    locale: "zh-TW", unsetLabel: "未設定", previousLabel: "上個月", nextLabel: "下個月", nextDayLabel: "隔天",
    startLabel: "開始時間", endLabel: "結束時間", startDateLabel: "開始日期", endDateLabel: "結束日期",
    start: "2026-12-14T22:30", end: "2026-12-15T00:30", preserve: "duration",
  },
  render: function Render(args) {
    const [, update] = useArgs<DateTimeRangePickerProps>();
    return <DateTimeRangePicker {...args} onChange={(start, end) => update({ start, end })} />;
  },
} satisfies Meta<typeof DateTimeRangePicker>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = { args: { onChange: () => {} } };
export const Flexible: Story = {
  args: {
    ...Playground.args, preserve: "end", startLabel: "開放時間", endLabel: "截止時間",
    startDateLabel: "開放日期", endDateLabel: "截止日期", end: "2026-12-21T22:30",
  },
};
