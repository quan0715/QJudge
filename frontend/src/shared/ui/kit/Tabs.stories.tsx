import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { CalendarIcon as Calendar, Settings, UserMultiple } from "@popcornt/ui";
import { Tabs, type TabsProps } from "./Tabs";
import { TextArea, TextInput } from "./TextField";

const meta = {
  title: "Shared/UI/Kit/Tabs",
  component: Tabs,
  tags: ["autodocs"],
  argTypes: {
    emphasis: { control: "radio", options: ["primary", "neutral"] },
    variant: { control: "radio", options: ["slash", "underline"] },
    tabs: { control: false },
    panels: { control: false },
    current: { control: "radio" },
    size: { control: "radio", options: ["sm", "lg"] },
  },
  parameters: {
    docs: { description: { component: "頁面檢視與題目編輯使用斜線，批改工具列使用底線。聚焦分頁後，按左右方向鍵切換，Home / End 跳到第一頁或最後一頁。表單可使用 panels 保留各頁尚未送出的輸入。" } },
  },
  decorators: [(Story) => (
    <div style={{ maxWidth: 640, background: "var(--qj-surface)", color: "var(--qj-text)", padding: 16 }}>
      <Story />
    </div>
  )],
  render: function Render(args) {
    const [, update] = useArgs();
    return <Tabs {...args} onSelect={(current) => update({ current })} />;
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<Extract<TabsProps<string>, { panels: object }>>;
export const Playground: Story = {
  argTypes: { current: { options: ["exams", "members", "settings"] } },
  args: {
    label: "教室", current: "exams", onSelect: () => {},
    tabs: [
      { key: "exams", label: "考試", icon: Calendar },
      { key: "members", label: "成員", icon: UserMultiple },
      { key: "settings", label: "設定", icon: Settings },
    ],
    panels: {
      exams: <p style={{ marginTop: 16 }}>期中測驗 · 週三 09:00 – 10:30</p>,
      members: <p style={{ marginTop: 16 }}>32 位學生、2 位助教</p>,
      settings: <p style={{ marginTop: 16 }}>教室名稱 · 資料結構</p>,
    },
  },
};

export const Compact: Story = {
  argTypes: { current: { options: ["result", "log"] } },
  args: {
    label: "執行輸出", size: "sm", lead: "執行輸出", current: "result", onSelect: () => {},
    tabs: [{ key: "result", label: "結果" }, { key: "log", label: "紀錄" }],
    panels: { result: <p>通過 3 / 3 筆測資</p>, log: <p>執行時間 24 ms</p> },
  },
};

export const Form: Story = {
  name: "保留表單輸入",
  argTypes: { current: { options: ["basic", "content"] } },
  args: {
    label: "題目編輯分頁", size: "sm", current: "basic", onSelect: () => {},
    tabs: [{ key: "basic", label: "基本資訊" }, { key: "content", label: "題目內容" }],
    panels: {
      basic: <TextInput label="題目名稱" defaultValue="兩數相加" />,
      content: <TextArea label="題目敘述" defaultValue="輸入兩個整數，輸出它們的和。" />,
    },
  },
};

export const Underline: Story = {
  name: "底線 · 批改工作台",
  argTypes: { current: { options: ["answers", "question"] } },
  args: {
    label: "批改檢視", variant: "underline", current: "answers", onSelect: () => {},
    tabs: [
      { key: "answers", label: "學生作答" },
      { key: "question", label: "題目與詳解" },
    ],
    panels: {
      answers: <p style={{ marginTop: 16 }}>已批改 8 / 12 份作答</p>,
      question: <p style={{ marginTop: 16 }}>輸入兩個整數，輸出它們的和。</p>,
    },
  },
};
