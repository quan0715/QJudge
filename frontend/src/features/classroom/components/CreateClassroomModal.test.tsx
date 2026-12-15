import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CreateClassroomModal } from "./CreateClassroomModal";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "white" }),
}));

vi.mock("@/shared/contexts/ToastContext", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

it("edits the title inline and reveals the optional description on demand", async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<CreateClassroomModal open onClose={vi.fn()} onSubmit={onSubmit} />);
  const submit = screen.getByTestId("create-classroom-submit");
  const name = screen.getByRole("textbox", { name: "教室名稱" });
  expect(screen.getByRole("heading", { level: 1 })).toContainElement(name);
  expect(name).toHaveValue("");
  expect(submit).toBeDisabled();
  fireEvent.change(name, { target: { value: "   " } });
  expect(submit).toBeDisabled();
  fireEvent.change(name, { target: { value: " 演算法設計 " } });
  expect(name).toHaveValue(" 演算法設計 ");
  expect(screen.getAllByRole("textbox")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "新增說明" }));
  expect(screen.getByRole("textbox", { name: "說明（選填）" })).toHaveFocus();
  fireEvent.change(screen.getByRole("textbox", { name: "說明（選填）" }), { target: { value: " 大二 " } });
  expect(screen.getByRole("textbox", { name: "說明（選填）" })).toHaveValue(" 大二 ");
  fireEvent.click(submit);
  expect(onSubmit).toHaveBeenCalledWith("演算法設計", "大二", undefined);
  await waitFor(() => expect(name).toHaveValue(""));
});

it("keeps the chosen icon when the name changes and submits it with the classroom", async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<CreateClassroomModal open onClose={vi.fn()} onSubmit={onSubmit} />);
  const avatar = screen.getByRole("button", { name: "更換教室圖示" });
  fireEvent.click(avatar);
  fireEvent.click(screen.getByRole("radio", { name: /資料庫|entityIcon.database/ }));
  expect(avatar).toHaveAttribute("aria-expanded", "false");
  fireEvent.change(screen.getByRole("textbox", { name: "教室名稱" }), { target: { value: "演算法" } });
  fireEvent.click(avatar);
  expect(screen.getByRole("radio", { name: /資料庫|entityIcon.database/ })).toBeChecked();
  fireEvent.click(screen.getByTestId("create-classroom-submit"));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("演算法", "", "database"));
});
