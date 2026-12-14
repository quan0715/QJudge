import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Dropdown } from "@carbon/react";
import { Choice } from "@/shared/ui/kit";
import { FilterPopover } from "./FilterPopover";

const meta: Meta = {
  title: "Shared/UI/FilterPopover",
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj;

const STATUS_OPTIONS = [
  { id: "all", label: "全部狀態" },
  { id: "AC", label: "Accepted" },
  { id: "WA", label: "Wrong Answer" },
  { id: "TLE", label: "Time Limit Exceeded" },
];

const FilterDemo = () => {
  const [status, setStatus] = useState("all");
  const [onlyMine, setOnlyMine] = useState(false);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
      <span style={{ color: "var(--cds-text-secondary)", fontSize: "0.875rem" }}>
        Active: {status !== "all" || onlyMine ? "Yes" : "No"}
      </span>
      <FilterPopover
        hasActiveFilters={status !== "all" || onlyMine}
        onReset={() => { setStatus("all"); setOnlyMine(false); }}
      >
        <Dropdown
          id="status"
          titleText="狀態"
          label="選擇狀態"
          items={STATUS_OPTIONS}
          itemToString={(item) => (typeof item === 'string' ? item : item?.label ?? "")}
          selectedItem={STATUS_OPTIONS.find((s) => s.id === status) ?? STATUS_OPTIONS[0]}
          onChange={({ selectedItem }) => {
            if (selectedItem) setStatus(selectedItem.id);
          }}
        />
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
