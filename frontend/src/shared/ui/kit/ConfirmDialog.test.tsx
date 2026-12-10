import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

const labels = { title: "變更考試？", body: "2 位學生已作答", confirmLabel: "變更", cancelLabel: "取消" };

it("presents the prompt and invokes the selected action", () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<ConfirmDialog open danger {...labels} onConfirm={onConfirm} onCancel={onCancel} />);
  expect(screen.getByRole("dialog", { name: labels.title })).toHaveAccessibleDescription(labels.body);
  const confirm = screen.getByRole("button", { name: labels.confirmLabel });
  expect(confirm).toHaveAttribute("data-kind", "danger");
  fireEvent.click(confirm);
  expect(onConfirm).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: labels.cancelLabel }));
  expect(onCancel).toHaveBeenCalledOnce();
});

it("cancels on Escape and restores focus to the invoking control", async () => {
  function Prompt() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>編輯</button>
        <ConfirmDialog open={open} {...labels} onConfirm={() => {}} onCancel={() => setOpen(false)} />
      </>
    );
  }
  render(<Prompt />);
  const opener = screen.getByRole("button", { name: "編輯" });
  opener.focus();
  fireEvent.click(opener);
  const cancel = screen.getByRole("button", { name: labels.cancelLabel });
  expect(cancel).toHaveFocus();
  fireEvent.keyDown(cancel, { key: "Escape" });
  await waitFor(() => expect(opener).toHaveFocus());
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("uses the shared dialog shell: a small dialog with its title in the bar and the action flush in the footer", () => {
  render(<ConfirmDialog open {...labels} onConfirm={() => {}} onCancel={() => {}} />);
  const dialog = screen.getByRole("dialog", { name: labels.title });
  expect(dialog).toHaveAttribute("data-size", "sm");
  expect(dialog.querySelector("header h2")).toHaveTextContent(labels.title);
  expect(screen.getByRole("button", { name: labels.confirmLabel })).toHaveAttribute("data-kind", "primary");
});
