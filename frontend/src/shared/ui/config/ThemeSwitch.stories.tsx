import type { Meta, StoryObj } from "@storybook/react-vite";
import { useArgs } from "storybook/preview-api";
import "@/i18n";
import { ThemeSwitch } from "./ThemeSwitch";

const meta = {
  title: "Shared/Settings/ThemeSwitch",
  component: ThemeSwitch,
  args: { value: "system", showLabel: true, size: "sm", onChange: () => {} },
  argTypes: {
    value: { control: "select", options: ["light", "dark", "system"] },
    showLabel: { control: "boolean" },
    label: { control: "text" },
    size: { control: "select", options: ["sm", "md", "lg"] },
  },
  render: function Render(args) {
    const [, update] = useArgs();
    return <ThemeSwitch {...args} onChange={(value) => update({ value })} />;
  },
} satisfies Meta<typeof ThemeSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
