import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { DateTimePicker, type DateTimePickerProps } from "./DateTimePicker";

const meta = {
  title: "Shared/UI/Kit/DateTimePicker",
  component: DateTimePicker,
  tags: ["autodocs"],
  parameters: {
    docs: { description: { component: "作為老師，我想指定一個時間點，例如公布成績的時間。尚未設定時，點「未設定」才會展開月曆。選好日期後可以選整刻，或輸入 0835 並按 Enter 設為 08:35。按 Escape 可取消這次輸入。" } },
  },
  args: {
    label: "公布時間", dateLabel: "公布日期", value: "2026-12-14T09:00",
    locale: "zh-TW", unsetLabel: "未設定", previousLabel: "上個月", nextLabel: "下個月",
  },
  render: function Render(args) {
    const [, update] = useArgs<DateTimePickerProps>();
    return <DateTimePicker {...args} onChange={(value) => update({ value })} />;
  },
} satisfies Meta<typeof DateTimePicker>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = { args: { onChange: () => {} } };
export const Unset: Story = { args: { ...Playground.args, value: "" } };
