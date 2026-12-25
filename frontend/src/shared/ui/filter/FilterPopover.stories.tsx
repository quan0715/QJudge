import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Dropdown } from "@popcornt/ui";
import { Choice } from "@/shared/ui/kit";
import { FilterPopover } from "./FilterPopover";

const meta: Meta = {
  title: "Shared/UI/FilterPopover",
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj;

const STATUS_OPTIONS = [
  { value: "all", label: "全部狀態" },
  { value: "AC", label: "Accepted" },
  { value: "WA", label: "Wrong Answer" },
  { value: "TLE", label: "Time Limit Exceeded" },
];

const FilterDemo = () => {
  const [status, setStatus] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
      <span style={{ color: "var(--qj-text-secondary)", fontSize: "0.875rem" }}>
        {status !== "all" || onlyMine ? "已套用篩選" : "全部提交"}
      </span>
      <FilterPopover
        hasActiveFilters={status !== "all" || onlyMine}
        onReset={() => { setStatus("all"); setOnlyMine(false); }}
      >
        <Dropdown label="狀態" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        <Choice
          type="checkbox"
          id="only-mine"
          checked={onlyMine}
          onChange={(event) => setOnlyMine(event.target.checked)}
        >
          只顯示我的
        </Choice>
      </FilterPopover>
    </div>
  );
};

export const Default: Story = {
  render: () => <FilterDemo />,
};
