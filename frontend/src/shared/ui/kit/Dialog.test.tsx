import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";
import { Button } from "./Button";

it("names itself by its title and renders the body, eyebrow and footer", () => {
  render(
    <Dialog open onClose={() => {}} title="建立教室" eyebrow="1 / 2" closeLabel="關閉" footer={<Button>建立</Button>}>
      <p>內容</p>
    </Dialog>,
  );
  const dialog = screen.getByRole("dialog", { name: "建立教室" });
  expect(dialog).toHaveTextContent("1 / 2");
  expect(dialog).toHaveTextContent("內容");
  expect(screen.getByRole("button", { name: "建立" })).toBeInTheDocument();
});

it("closes from the close button and from Escape, then returns focus to the opener", async () => {
  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>開啟</button>
        <Dialog open={open} onClose={() => setOpen(false)} title="設定" closeLabel="關閉">
          <input aria-label="名稱" />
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

it("renders nothing while closed", () => {
  const onClose = vi.fn();
  render(<Dialog open={false} onClose={onClose} title="設定" closeLabel="關閉">內容</Dialog>);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});
