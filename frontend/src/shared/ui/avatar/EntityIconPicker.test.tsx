import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EntityIconPicker } from "./EntityIconPicker";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({
  useTheme: () => ({ theme: "g100" }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it("selects what the name suggests until a choice is saved, and reports a new choice", () => {
  const onChange = vi.fn();
  const view = render(
    <EntityIconPicker label="Icon" name="資料庫系統" value="" onChange={onChange} />,
  );
  const group = screen.getByRole("radiogroup", { name: "Icon" });
  expect(group).toHaveAttribute("data-shape", "square");
  expect(screen.getByRole("radio", { name: "entityIcon.database" })).toBeChecked();

  fireEvent.click(screen.getByRole("radio", { name: "entityIcon.math" }));
  expect(onChange).toHaveBeenCalledWith("math");

  view.rerender(
    <EntityIconPicker label="Icon" name="資料庫系統" value="math" onChange={onChange} />,
  );
  expect(screen.getByRole("radio", { name: "entityIcon.math" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "entityIcon.database" })).not.toBeChecked();
});

it("preserves the saved selection and disables every option while locked", () => {
  render(<EntityIconPicker label="Icon" name="Math" value="structure" disabled onChange={vi.fn()} />);
  expect(screen.getByRole("radio", { name: "entityIcon.structure" })).toBeChecked();
  for (const option of screen.getAllByRole("radio")) expect(option).toBeDisabled();
});
