import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminRecords } from "./AdminRecords";

const mobile = vi.hoisted(() => ({ value: false }));
vi.mock("@/shared/hooks", () => ({ useMediaQuery: () => mobile.value }));

it("keeps the same record action when the table becomes a mobile list", () => {
  const update = vi.fn();
  const records = (
    <AdminRecords
      label="使用者"
      rows={[{ id: 31, name: "林澄" }]}
      rowKey={(user) => user.id}
      columns={[
        { key: "name", label: "姓名", cell: (user) => user.name },
        { key: "action", label: "操作", cell: (user) => <button onClick={() => update(user.id)}>變更角色</button> },
      ]}
    />
  );
  const { rerender } = render(records);
  expect(within(screen.getByRole("table")).getByText("林澄")).toBeVisible();
  mobile.value = true;
  rerender(<div>{records}</div>);
  const list = screen.getByRole("list", { name: "使用者" });
  expect(within(list).getByText("姓名")).toBeVisible();
  expect(within(list).getByText("林澄")).toBeVisible();
  fireEvent.click(within(list).getByRole("button"));
  expect(update).toHaveBeenCalledWith(31);
});
