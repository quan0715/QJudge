import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tag } from "./Tag";

const meta = {
  title: "Shared/UI/Kit/Tag",
  component: Tag,
  args: { children: "資料結構", variant: "marker" },
  argTypes: { variant: { control: "radio", options: ["marker", "block"] } },
} satisfies Meta<typeof Tag>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = {};
export const QuestionBank: Story = { args: { children: "程式設計題庫", variant: "block" } };
export const Dismissible: Story = {
  render: function Tags() {
    const [tags, setTags] = useState(["排序", "遞迴", "二元樹"]);
    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tags.map((tag) => (
          <Tag key={tag} dismissLabel={`移除 ${tag}`} onDismiss={() => setTags(tags.filter((item) => item !== tag))}>
            {tag}
          </Tag>
        ))}
      </div>
    );
  },
};
