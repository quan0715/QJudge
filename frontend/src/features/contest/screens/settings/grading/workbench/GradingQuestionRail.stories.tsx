import type { Meta, StoryObj } from "@storybook/react-vite";
import { Theme } from "@carbon/react";
import "@/i18n";
import "@/shared/ui/kit/tokens.scss";
import { GradingQuestionRail, type GradingRailUnit } from "./GradingQuestionRail";

const units: GradingRailUnit[] = Array.from({ length: 14 }, (_, index) => ({
  id: `u${index + 1}`, number: String(index + 1), title: `第 ${index + 1} 題：Consider the following C++ code`,
  graded: index < 5 ? 50 : index === 5 ? 20 : 0, total: 50,
  aiStatus: index === 6 ? "running" : index === 9 ? "failed" : undefined,
  appealsAwaiting: index === 2 || index === 5 ? 1 : 0,
}));

const meta = {
  title: "features/contest/grading/GradingQuestionRail",
  component: GradingQuestionRail,
  args: { title: "批改列表", units, activeId: "u3", disabled: false, onSelect: () => {} },
  decorators: [(Story, { parameters }) => (
    <Theme theme={parameters.carbonTheme ?? "g100"}>
      <div data-carbon-theme={parameters.carbonTheme ?? "g100"} style={{ width: 240, height: 640, display: "flex", background: "var(--qj-canvas)" }}><Story /></div>
    </Theme>
  )],
} satisfies Meta<typeof GradingQuestionRail>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Dark: Story = {};
export const Light: Story = { parameters: { carbonTheme: "white" } };
