import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useRegisterExamHandIn, useExamHandIn, type ExamHandInHandler } from "./ExamHandIn";
import { ExamHandInProvider } from "./ExamHandInProvider";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast }) }));
function Trigger({ handler }: { handler?: ExamHandInHandler }) {
  useRegisterExamHandIn(handler ?? null);
  return <button onClick={useExamHandIn().open}>Open</button>;
}
function setup(result = true, registered?: ExamHandInHandler) {
  const fallback: ExamHandInHandler = {
    items: () => [{ id: "a", label: "1", state: "unanswered" }, { id: "b", label: "2", state: "answered", marked: true }],
    jumpTo: vi.fn(), submit: vi.fn(async () => result), receiptPath: "/receipt",
  };
  render(<MemoryRouter><Routes><Route path="/" element={<ExamHandInProvider fallback={fallback}>
    <Trigger handler={registered} /></ExamHandInProvider>} /><Route path="/receipt" element={<h1>Receipt</h1>} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  return fallback;
}
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "確定交卷" }));
it("lists unanswered and marked questions", () => {
  setup();
  for (const name of ["1","2"]) expect(screen.getByRole("button", { name })).toBeVisible();
});
it("jumping to a question closes the dialog", () => {
  const handler = setup();
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(handler.jumpTo).toHaveBeenCalledWith("b");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("navigates to the receipt after a successful hand-in", async () => {
  setup(); confirm(); expect(await screen.findByRole("heading", { name: "Receipt" })).toBeVisible();
});
it("keeps the dialog open and toasts when hand-in fails", async () => {
  setup(false); confirm(); await waitFor(() => expect(showToast).toHaveBeenCalled());
  expect(screen.getByRole("dialog")).toBeVisible();
});
it("registered handler wins over the fallback", async () => {
  const registered = { items: () => [], jumpTo: vi.fn(), submit: vi.fn(async () => true), receiptPath: "/receipt" };
  const fallback = setup(true, registered); confirm();
  await screen.findByRole("heading", { name: "Receipt" });
  expect(registered.submit).toHaveBeenCalledOnce(); expect(fallback.submit).not.toHaveBeenCalled();
});
it("keeps the dialog open and shows progress while handing in", async () => {
  let finish = (_: boolean) => {};
  const registered = { items: () => [], jumpTo: vi.fn(), receiptPath: "/receipt",
    submit: vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })) };
  setup(true, registered); confirm();
  expect(screen.getByRole("dialog")).toBeVisible();
  const submitting = screen.getByRole("button", { name: "交卷中…" });
  expect(submitting).toBeDisabled();
  fireEvent.click(submitting);
  fireEvent.keyDown(submitting, { key: "Escape" });
  expect(registered.submit).toHaveBeenCalledOnce();
  expect(screen.queryByRole("heading", { name: "Receipt" })).toBeNull();
  expect(screen.getByRole("button", { name: "回到作答" })).toBeDisabled();
  finish(true);
  expect(await screen.findByRole("heading", { name: "Receipt" })).toBeVisible();
});

it("keeps a marked blank question in both groups", () => {
  setup(true, { items: () => [{id:"a",label:"A",state:"unanswered",marked:true}],
    jumpTo:vi.fn(), submit:vi.fn(), receiptPath:"/receipt" });
  expect(screen.getAllByRole("button", { name: "A" })).toHaveLength(2);
});
