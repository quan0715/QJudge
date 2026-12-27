import { useState } from "react";
import { NumberInput } from "@popcornt/ui";
import { Button, TextInput } from "@/shared/ui/kit";
import { DemoSwitch, DemoSelect } from "@/shared/ui/kit/FieldDemos.story";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Section, FieldRow, ActionRow } from "./SettingsPanel";

function DemoNumber({ initial, ...props }: Omit<React.ComponentProps<typeof NumberInput>, "value" | "onChange"> & { initial: number }) {
  const [value, setValue] = useState<number | null>(initial);
  return <NumberInput {...props} value={value} onChange={setValue} />;
}

const meta: Meta = {
  title: "Shared/Layout/SettingsPanel",
  parameters: {
    docs: {
      description: {
        component:
          "Settings 頁面的 layout 基礎元件。`Section` 分群、`FieldRow` 放全寬控件、`ActionRow` 放 label↔控件 的橫向排版。用於 Contest / Classroom / Auth 各種設定頁面。",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const AllPrimitives: Story = {
  parameters: {
    docs: {
      description: { story: "完整展示 Section > FieldRow + ActionRow 的組合。" },
    },
  },
  render: () => (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <Section title="基本資訊" description="這些資訊會顯示在公開頁面上">
        <FieldRow label="名稱" description="顯示在列表和頁首的名稱">
          <TextInput id="sp-name" label="名稱" hideLabel placeholder="輸入名稱" />
        </FieldRow>
        <FieldRow label="描述">
          <TextInput id="sp-desc" label="描述" hideLabel placeholder="簡短描述" />
        </FieldRow>
      </Section>

      <Section
        title="狀態與權限"
        action={<Button kind="ghost" size="sm">重設</Button>}
      >
        <ActionRow label="公開狀態" description="Published 後學生即可加入">
          <DemoSelect
            id="sp-status"
            label="公開狀態"
            options={[
              { value: "draft", label: "Draft" },
              { value: "published", label: "Published" },
            ]}
          />
        </ActionRow>
        <ActionRow label="需要密碼" description="加入時需輸入密碼">
          <DemoSwitch id="sp-password" label="需要密碼" />
        </ActionRow>
      </Section>

      <Section title="進階設定">
        <ActionRow label="最大警告次數">
          <DemoNumber id="sp-max" min={0} max={10} initial={3} label="上限" hideLabel size="sm" />
        </ActionRow>
      </Section>
    </div>
  ),
};

export const SectionVariants: Story = {
  parameters: {
    docs: {
      description: { story: "Section 的各種變體：有/無 description、有/無 action。" },
    },
  },
  render: () => (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <Section title="只有標題">
        <ActionRow label="Switch">
          <DemoSwitch id="sv-1" label="Switch" />
        </ActionRow>
      </Section>

      <Section title="有描述" description="這段文字會顯示在標題下方，用來補充說明">
        <ActionRow label="Switch">
          <DemoSwitch id="sv-2" label="Switch" />
        </ActionRow>
      </Section>

      <Section title="有 Action" action={<Button kind="ghost" size="sm">編輯</Button>}>
        <ActionRow label="Switch">
          <DemoSwitch id="sv-3" label="Switch" />
        </ActionRow>
      </Section>

      <Section
        title="完整版"
        description="同時有描述和 action"
        action={<Button kind="danger" size="sm">重設</Button>}
      >
        <ActionRow label="Switch">
          <DemoSwitch id="sv-4" label="Switch" />
        </ActionRow>
      </Section>
    </div>
  ),
};

export const FieldRowPlayground: Story = {
  parameters: {
    docs: {
      description: { story: "FieldRow 搭配文字和數字輸入欄位。" },
    },
  },
  render: () => (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <Section title="FieldRow 展示">
        <FieldRow label="文字輸入" description="一般的 TextInput">
          <TextInput id="fr-text" label="文字輸入" hideLabel placeholder="輸入文字" />
        </FieldRow>
        <FieldRow label="數字輸入" description="NumberInput，有最大最小值限制">
          <DemoNumber id="fr-num" min={1} max={100} initial={10} label="數字輸入" hideLabel />
        </FieldRow>
        <FieldRow label="無描述的欄位">
          <TextInput id="fr-nodesc" label="無描述的欄位" hideLabel placeholder="沒有 description" />
        </FieldRow>
      </Section>
    </div>
  ),
};

export const ActionRowPlayground: Story = {
  parameters: {
    docs: {
      description: { story: "ActionRow 搭配不同的 inline 控件：Switch, Select, Button。" },
    },
  },
  render: () => (
    <div style={{ maxWidth: 800, margin: "0 auto" }}>
      <Section title="ActionRow 展示">
        <ActionRow label="Switch 控件" description="最常見的用法，左邊文字右邊 Switch">
          <DemoSwitch id="ar-toggle" label="Switch 控件" />
        </ActionRow>
        <ActionRow label="Select 控件" description="下拉選單放在右邊">
          <DemoSelect
            id="ar-select"
            label="選擇項目"
            options={[
              { value: "a", label: "選項 A" },
              { value: "b", label: "選項 B" },
            ]}
          />
        </ActionRow>
        <ActionRow label="Button 控件" description="動作按鈕放在右邊">
          <Button kind="secondary" size="sm">執行動作</Button>
        </ActionRow>
      </Section>
    </div>
  ),
};
