import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarIcon as Calendar } from "@popcornt/ui";
import { ChoiceListIcon, CodeBracketsIcon } from "./FormatIcons";

const meta = {
  title: "Shared/UI/Kit/FormatIcons",
  component: ChoiceListIcon,
  args: { size: 24 },
  argTypes: { size: { control: "inline-radio", options: [16, 20, 24, 32] } },
} satisfies Meta<typeof ChoiceListIcon>;
export default meta;

export const Playground: StoryObj<typeof meta> = {
  render: ({ size }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <ChoiceListIcon size={size} />
      <CodeBracketsIcon size={size} />
      <Calendar size={size} />
    </div>
  ),
};
