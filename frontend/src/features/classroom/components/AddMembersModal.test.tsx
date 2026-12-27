import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { addMembers } from "@/infrastructure/api/repositories/classroom.repository";
import { AddMembersModal } from "./AddMembersModal";

vi.mock("@/infrastructure/api/repositories/classroom.repository", () => ({ addMembers: vi.fn() }));
vi.mock("@/shared/contexts/ToastContext", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const openModal = () =>
  render(<AddMembersModal open classroomId="c" onAdded={vi.fn()} onClose={vi.fn()} />);

it("submits only distinct valid identifiers and clears the result on editing", async () => {
  vi.mocked(addMembers).mockResolvedValue({ added: ["Alice"], already_exists: [], not_found: [] });
  openModal();
  const input = screen.getByRole("textbox");
  const submit = screen.getByRole("button", { name: "addMembersModal.confirm" });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "Alice;alice;bad name" } });
  expect(screen.getByRole("table")).toHaveTextContent("bad name");
  fireEvent.click(submit);
  await waitFor(() => expect(addMembers).toHaveBeenCalledWith("c", ["Alice"], "student"));
  await waitFor(() => expect(screen.getByRole("table")).not.toHaveTextContent("bad name"));
  fireEvent.change(input, { target: { value: "" } });
  expect(submit).toBeDisabled();
  expect(screen.queryByRole("table")).toBeNull();
});

it("does not append an older file when reads finish out of order", async () => {
  openModal();
  const file = screen.getByLabelText("addMembersModal.importCsv");
  let finish!: (text: string) => void;
  const slow = { name: "old.csv", text: () => new Promise<string>(resolve => { finish = resolve; }) };
  const fast = { name: "new.csv", text: async () => "Alice" };
  fireEvent.change(file, { target: { files: [slow] } });
  fireEvent.change(file, { target: { files: [fast] } });
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("Alice"));
  await act(async () => { finish("Bob"); });
  expect(screen.getByRole("textbox")).toHaveValue("Alice");
});
