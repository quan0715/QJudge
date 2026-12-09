import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogMeta,
  DialogSummary,
  DialogTitle,
} from "./Dialog";

it("names itself by the bar title and renders the parts the caller gives it", () => {
  const onSubmit = vi.fn();
  render(
    <Dialog open onClose={() => {}}>
      <DialogBar>
        <DialogTitle>建立教室</DialogTitle>
        <DialogMeta>1 / 2</DialogMeta>
        <DialogClose label="關閉" />
      </DialogBar>
      <DialogBody>內容</DialogBody>
      <DialogFooter>
        <DialogCancel>取消</DialogCancel>
        <DialogSummary>將新增 2 位</DialogSummary>
        <DialogAction trailingIcon={<span data-testid="icon" />} onClick={onSubmit}>建立</DialogAction>
      </DialogFooter>
    </Dialog>,
  );
  const dialog = screen.getByRole("dialog", { name: "建立教室" });
  expect(dialog).toHaveTextContent("1 / 2");
  expect(dialog).toHaveTextContent("內容");
  expect(dialog).toHaveTextContent("將新增 2 位");
  expect(screen.getByTestId("icon")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "建立" }));
  expect(onSubmit).toHaveBeenCalledOnce();
});

it("can drop the bar and name itself by a display title in the body", () => {
  render(
    <Dialog open onClose={() => {}}>
      <DialogBody>
        <DialogTitle display>要建立哪一種考試？</DialogTitle>
      </DialogBody>
    </Dialog>,
  );
  const dialog = screen.getByRole("dialog", { name: "要建立哪一種考試？" });
  expect(dialog.querySelector("header")).toBeNull();
});

it("closes from the close button and from Escape, then returns focus to the opener", async () => {
  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>開啟</button>
        <Dialog open={open} onClose={() => setOpen(false)}>
          <DialogBar>
            <DialogTitle>設定</DialogTitle>
            <DialogClose label="關閉" />
          </DialogBar>
          <DialogBody><input aria-label="名稱" /></DialogBody>
        </Dialog>
      </>
    );
  }
  render(<Host />);
  const opener = screen.getByRole("button", { name: "開啟" });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(screen.getByRole("button", { name: "關閉" }));
  await waitFor(() => expect(opener).toHaveFocus());
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(opener);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "名稱" }), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps a disabled action from firing and marks danger actions", () => {
  const onClick = vi.fn();
  render(
    <Dialog open onClose={() => {}}>
      <DialogBody><DialogTitle display>移除</DialogTitle></DialogBody>
      <DialogFooter>
        <DialogAction disabled onClick={onClick}>送出</DialogAction>
        <DialogAction kind="danger">移除</DialogAction>
      </DialogFooter>
    </Dialog>,
  );
  fireEvent.click(screen.getByRole("button", { name: "送出" }));
  expect(onClick).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "移除" })).toHaveAttribute("data-kind", "danger");
});

it("renders nothing while closed", () => {
  const onClose = vi.fn();
  render(
    <Dialog open={false} onClose={onClose}>
      <DialogBody><DialogTitle display>設定</DialogTitle></DialogBody>
    </Dialog>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});
