import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Choice } from "./Choice";

it("keeps a card's description separate from its label and supports label clicks", () => {
  const onChange = vi.fn();
  render(
    <Choice type="checkbox" variant="card" description="供學生手寫" onChange={onChange}>
      保留作答空間
    </Choice>,
  );
  const option = screen.getByRole("checkbox", { name: /保留作答空間/ });
  expect(option).toHaveAccessibleDescription("供學生手寫");
  fireEvent.click(screen.getByText("保留作答空間"));
  expect(option).toBeChecked();
  expect(onChange).toHaveBeenCalledOnce();
});

it("supports partially selected and disabled choices", () => {
  const onChange = vi.fn();
  render(<Choice type="checkbox" indeterminate disabled onChange={onChange}>全選</Choice>);
  const option = screen.getByRole("checkbox", { name: "全選" });
  expect(option).toBePartiallyChecked();
  fireEvent.click(screen.getByText("全選"));
  expect(onChange).not.toHaveBeenCalled();
});
