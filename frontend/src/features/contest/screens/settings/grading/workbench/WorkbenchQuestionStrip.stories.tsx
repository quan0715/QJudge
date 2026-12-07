import type { Meta, StoryObj } from "@storybook/react-vite";
import { Theme } from "@carbon/react";
import "@/i18n";
import "@/shared/ui/kit/tokens.scss";
import { WorkbenchQuestionStrip, type StripUnit } from "./WorkbenchQuestionStrip";
import styles from "./GradingWorkbench.module.scss";

const units: StripUnit[] = Array.from({ length: 14 }, (_, index) => ({
  id: `u${index + 1}`, number: String(index + 1), title: `第 ${index + 1} 題`,
  graded: index < 5 ? 50 : index === 5 ? 20 : 0, total: 50,
  aiStatus: index === 6 ? "running" : index === 9 ? "failed" : undefined,
  appealsAwaiting: index === 2 || index === 5 ? 1 : 0,
}));

const meta = {
  title: "features/contest/grading/WorkbenchQuestionStrip",
  component: WorkbenchQuestionStrip,
  args: { units, activeId: "u3", disabled: false, onSelect: () => {} },
  decorators: [(Story, { parameters }) => (
    <Theme theme={parameters.carbonTheme ?? "g100"}>
      <div data-carbon-theme={parameters.carbonTheme ?? "g100"} className={styles.root} data-workspace style={{ height: 640 }}><Story /></div>
    </Theme>
  )],
} satisfies Meta<typeof WorkbenchQuestionStrip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Dark: Story = {};
export const Light: Story = { parameters: { carbonTheme: "white" } };
