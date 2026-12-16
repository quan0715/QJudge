import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Choice } from "./Choice";
import { RadioGroup } from "./RadioGroup";
import { DemoSelect, DemoSwitch } from "./FieldDemos.story";

const meta = {
  title: "Shared/UI/Kit/Choice",
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ExamExport: Story = {
  render: function ExportOptions() {
    const [target, setTarget] = useState<string | null>(null);
    const [includeAnswerArea, setIncludeAnswerArea] = useState(false);
    return (
      <div
        style={{
          maxWidth: 420,
          color: "var(--qj-text)",
          background: "var(--qj-surface)",
          padding: 16,
        }}
      >
        <RadioGroup
          name="export"
          label="匯出類型"
          value={target}
          onChange={setTarget}
          options={[
            { value: "question", label: "題目卷 — 僅包含題目與選項" },
            { value: "answer", label: "答案卷 — 包含題目、選項與正確答案" },
          ]}
        />
        {target === "question" && (
          <Choice
            type="checkbox"
            checked={includeAnswerArea}
            onChange={(event) => setIncludeAnswerArea(event.target.checked)}
          >
            保留作答空間
          </Choice>
        )}
      </div>
    );
  },
};

export const Settings: Story = {
  render: () => (
    <div
      style={{
        maxWidth: 320,
        display: "grid",
        gap: 16,
        color: "var(--qj-text)",
        background: "var(--qj-surface)",
        padding: 16,
      }}
    >
      <DemoSelect
        id="bank-category"
        label="分類"
        hideLabel={false}
        options={[
          { value: "coding", label: "程式題" },
          { value: "exam", label: "考卷題" },
        ]}
      />
      <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        需要密碼
        <DemoSwitch id="password" label="需要密碼" />
      </label>
    </div>
  ),
};

export const ExportCards: Story = {
  render: () => (
    <div role="radiogroup" aria-label="匯出類型" style={{ display: "grid", gap: 12, width: "min(22rem, 80vw)" }}>
      <Choice type="radio" variant="card" name="export-card" defaultChecked description="僅包含題目與選項">
        題目卷
      </Choice>
      <Choice type="radio" variant="card" name="export-card" description="包含題目、選項與正確答案">
        答案卷
      </Choice>
    </div>
  ),
};
