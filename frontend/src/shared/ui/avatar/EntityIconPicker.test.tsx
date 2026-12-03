import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EntityIconPicker } from "./EntityIconPicker";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it("selects what the name suggests until a choice is saved, and reports a new choice", () => {
  const onChange = vi.fn();
  const view = render(
    <EntityIconPicker label="Icon" name="資料庫系統" identity="a" value="" onChange={onChange} />,
  );
  const group = screen.getByRole("radiogroup", { name: "Icon" });
  expect(group).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "entityIcon.database" })).toBeChecked();

  fireEvent.click(screen.getByRole("radio", { name: "entityIcon.math" }));
  expect(onChange).toHaveBeenCalledWith("math");

  view.rerender(
    <EntityIconPicker label="Icon" name="資料庫系統" identity="a" value="math" onChange={onChange} />,
  );
  expect(screen.getByRole("radio", { name: "entityIcon.math" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "entityIcon.database" })).not.toBeChecked();
});
