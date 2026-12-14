import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import "@/i18n";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { LanguageSwitch } from "./LanguageSwitch";

const meta = {
  title: "Shared/Settings/LanguageSwitch",
  component: LanguageSwitch,
  args: { value: "zh-TW", showLabel: true, size: "sm", onChange: () => {} },
  argTypes: {
    value: { control: "select", options: SUPPORTED_LANGUAGES.map(({ id }) => id) },
    showLabel: { control: "boolean" },
    label: { control: "text" },
    size: { control: "select", options: ["sm", "md", "lg"] },
  },
  render: function Render(args) {
    const [, update] = useArgs();
    return <LanguageSwitch {...args} onChange={(value) => update({ value })} />;
  },
} satisfies Meta<typeof LanguageSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
