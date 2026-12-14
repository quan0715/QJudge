import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import { WordChoices, type WordChoicesProps } from "./WordChoices";

const meta = {
  title: "Shared/UI/Kit/WordChoices",
  component: WordChoices,
  tags: ["autodocs"],
  args: {
    label: "計時方式",
    options: [{ value: "sync", label: "固定時段" }, { value: "async", label: "彈性時段" }],
    value: "sync",
    onChange: () => {},
  },
  render: function Render(args) {
    const [, update] = useArgs<WordChoicesProps<string | number>>();
    return <WordChoices {...args} onChange={(value) => update({ value })} />;
  },
} satisfies Meta<typeof WordChoices>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const Duration: Story = {
  args: {
    label: "考試長度",
    options: [{ value: 30, label: "30 分" }, { value: 60, label: "1 小時" }, { value: "custom", label: "自訂" }],
    value: null,
  },
};

export const Segmented: Story = {
  args: {
    variant: "segmented", label: "語言", value: "zh-TW",
    options: [
      { value: "zh-TW", label: "繁", ariaLabel: "繁體中文" },
      { value: "en", label: "EN", ariaLabel: "English" },
    ],
  },
};
