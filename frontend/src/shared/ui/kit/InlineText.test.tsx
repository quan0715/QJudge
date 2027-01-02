import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InlineText } from "./InlineText";

it("edits the text where it reads, one line for a title", () => {
  const onChange = vi.fn();
  render(<InlineText label="考試名稱" variant="title" value="期中考" onChange={onChange} />);
  const title = screen.getByRole("textbox", { name: "考試名稱" });
  expect(title.tagName).toBe("INPUT");
  fireEvent.change(title, { target: { value: "期末考" } });
  expect(onChange).toHaveBeenCalledWith("期末考");
});

it("keeps several lines for body text and shows its name while empty", () => {
  render(<InlineText label="考試說明" multiline value="" onChange={vi.fn()} />);
  const body = screen.getByRole("textbox", { name: "考試說明" });
  expect(body.tagName).toBe("TEXTAREA");
  expect(body).toHaveAttribute("placeholder", "考試說明");
});

it("reflects a replaced draft and reports focus and blur while preserving an accessible validation state", () => {
  const props = {
    label: "考試說明", multiline: true, onChange: vi.fn(), onFocus: vi.fn(), onBlur: vi.fn(),
  };
  const { rerender } = render(<InlineText {...props} value="" error />);
  const field = screen.getByRole("textbox", { name: "考試說明" });
  expect(field).toHaveAttribute("aria-invalid", "true");
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: "第一行\n第二行" } });
  fireEvent.blur(field);
  expect(props.onFocus).toHaveBeenCalledOnce();
  expect(props.onBlur).toHaveBeenCalledOnce();
  expect(props.onChange).toHaveBeenCalledWith("第一行\n第二行");
  rerender(<InlineText {...props} value="已發布" readOnly />);
  expect(field).toHaveValue("已發布");
  expect(field).toHaveAttribute("readonly");
  expect(field).not.toHaveAttribute("aria-invalid");
});
