import "@/i18n";
vi.unmock("react-i18next");
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import BasicInfoSection from "./BasicInfoSection";
const { save, blur } = vi.hoisted(() => ({ save: vi.fn(), blur: vi.fn() }));
const tags = vi.hoisted(() => ({
  getTags: vi.fn(), createTag: vi.fn(), updateTag: vi.fn(), deleteTag: vi.fn(),
}));
const user = vi.hoisted(() => ({ role: "teacher" }));
vi.mock("@/features/auth", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/infrastructure/api/repositories/problem.repository", () => tags);
vi.mock("./ContentSection", () => ({HintField: () => null}));
vi.mock("@/features/problems/components/edit/common", () => ({
  AutoSaveField: ({name, children}: {name: string; children: (props: object) => ReactNode}) => children({
    field: {value: name === "existingTagIds" ? [1] : name === "title" ? "Original" : name === "difficulty" ? "easy" : 128, onChange: vi.fn(), onBlur: vi.fn()},
    onAutoSaveChange: (value: unknown) => save(name, value), onAutoSaveBlur: () => blur(name), invalid: false,
  }),
}));
it("names problem controls and preserves their editing callbacks", () => {
  render(<BasicInfoSection showTags={false} />);
  const title = screen.getByRole("textbox", {name: "題目標題"});
  expect(title).toHaveAccessibleDescription("顯示於題目列表與題目頁面的標題");
  fireEvent.change(title, {target:{value:"New title"}});
  expect(save).toHaveBeenCalledWith("title", "New title");
  const difficulty = screen.getByRole("combobox", {name:"難度"});
  expect(difficulty).toHaveAccessibleDescription("顯示於題庫與競賽列表中");
  fireEvent.change(difficulty, {target:{value:"hard"}});
  expect(save).toHaveBeenCalledWith("difficulty", "hard");
});
it("leaves title and hint to the content tab when asked", () => {
  render(<BasicInfoSection showTags={false} hideContentFields />);
  expect(screen.queryByRole("textbox", {name: "題目標題"})).toBeNull();
  expect(screen.getByRole("combobox", {name:"難度"})).toBeInTheDocument();
});

it.each([
  ["time-limit", "timeLimit", 100, 1200],
  ["memory-limit", "memoryLimit", 16, 256],
] as const)("keeps %s numeric with a single blur save", (id, name, step, value) => {
  save.mockClear();
  blur.mockClear();
  const { container } = render(<BasicInfoSection showTags={false} hideContentFields />);
  const input = container.querySelector<HTMLInputElement>("#" + id)!;
  expect(input).toHaveAttribute("aria-valuemin", String(step));
  expect(input).toHaveAccessibleName();
  expect(input).toHaveAccessibleDescription();
  input.focus();
  fireEvent.change(input, { target: { value: String(value) } });
  expect(input).toHaveFocus();
  expect(save).toHaveBeenCalledExactlyOnceWith(name, value);
  fireEvent.blur(input);
  expect(blur).toHaveBeenCalledExactlyOnceWith(name);
  save.mockClear();
  fireEvent.keyDown(input, { key: "ArrowUp" });
  expect(save).toHaveBeenCalledExactlyOnceWith(name, 128 + step);
});

async function openTags(role: string, color = "#0f62fe") {
  user.role = role;
  save.mockClear();
  tags.getTags.mockResolvedValue([{ id: 1, slug: "array", name: "陣列", color }]);
  render(<BasicInfoSection hideContentFields />);
  fireEvent.click(await screen.findByRole("button", { name: /標籤.*陣列/ }));
  const manage = screen.queryByRole("button", { name: "管理標籤" });
  if (manage) fireEvent.click(manage);
  return manage;
}

const press = (name: string) => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

it("keeps shared tag management out of the student picker", async () => {
  expect(await openTags("student")).toBeNull();
});

it("keeps a failed tag draft and applies the new ID on retry", async () => {
  tags.createTag.mockRejectedValueOnce(new Error("名稱重複")).mockResolvedValueOnce({ id: 2 });
  await openTags("teacher");
  press("新增標籤");
  const input = screen.getByRole("textbox", { name: /標籤名稱/ });
  fireEvent.change(input, { target: { value: "排序" } });
  press("建立並套用");
  expect(await screen.findByText("名稱重複")).toBeVisible();
  expect(input).toHaveValue("排序");
  expect(save).not.toHaveBeenCalled();
  press("建立並套用");
  await waitFor(() => expect(save).toHaveBeenCalledWith("existingTagIds", [1, 2]));
});

it("preserves the assigned category colour when a teacher renames a shared tag", async () => {
  await openTags("teacher", "#8a3ffc");
  press("編輯 陣列");
  expect(screen.queryByRole("button", { name: "刪除共用標籤" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: /標籤名稱/ }), { target: { value: "矩陣" } });
  press("儲存");
  await waitFor(() => expect(tags.updateTag).toHaveBeenCalledWith("array", { name: "矩陣", color: "#8a3ffc" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("requires admin confirmation before removal and clears the selected ID", async () => {
  await openTags("admin");
  press("編輯 陣列");
  press("刪除共用標籤");
  expect(tags.deleteTag).not.toHaveBeenCalled();
  press("確認刪除");
  await waitFor(() => expect(save).toHaveBeenCalledWith("existingTagIds", []));
  expect(tags.deleteTag).toHaveBeenCalledWith("array");
});
