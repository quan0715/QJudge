import userEvent from "@testing-library/user-event";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";

import { ModelSelect } from "./ModelSelect";

describe("ModelSelect", () => {
  it("uses a neutral disabled placeholder when no models are available", () => {
    render(
      <ModelSelect models={[]} selectedModelId={null} onChange={vi.fn()} />,
    );

    const trigger = screen.getByRole("button", { name: /model|模型/i });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent(
      /modelUnavailable|unavailable|無可用模型/i,
    );
    expect(trigger).not.toHaveTextContent("gpt-5-nano");
  });
  it("selects with the keyboard and closes with Escape while retaining focus", async () => {
    const onChange = vi.fn();
    render(<ModelSelect models={[{id: "a", label: "Alpha"}, {id: "b", label: "Beta"}]} selectedModelId="a" onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: /model|模型/i });
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(await screen.findByRole("menu")).toBeVisible();
    await userEvent.keyboard("{End}{Enter}");
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("b"));
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    expect(await screen.findByRole("menu")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
    expect(trigger).toHaveFocus();
  });
});

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
beforeAll(() => { HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterAll(() => { HTMLElement.prototype.scrollIntoView = originalScrollIntoView; });
