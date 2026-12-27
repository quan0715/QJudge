import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuestionScoreInput } from "./QuestionScoreInput";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values?: Record<string, string>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, key) => values?.[key] ?? ""),
  }),
}));

function renderInput(onCommit = vi.fn()) {
  render(<QuestionScoreInput id="s" value={10} integerOnly onCommit={onCommit} />);
  const input = screen.getByRole("spinbutton", { name: "配分" });
  fireEvent.focus(input);
  return { input, onCommit };
}

describe("QuestionScoreInput", () => {
  it("commits a changed positive integer on blur", () => {
    const { input, onCommit } = renderInput();
    fireEvent.change(input, { target: { value: "20" } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith(20);
  });

  it.each(["2.5", "0"])("reverts invalid integer input %s on blur without committing", (value) => {
    const { input, onCommit } = renderInput();
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input).toHaveValue("10");
  });

  it("does not commit an unchanged value", () => {
    const { input, onCommit } = renderInput();
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits a step button change without requiring input focus", async () => {
    const onCommit = vi.fn();
    render(<QuestionScoreInput id="s" value={10} integerOnly onCommit={onCommit} />);
    const [, increase] = screen.getAllByRole("button");
    await act(async () => { fireEvent.click(increase!); });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(11);
  });

  it("reports every keystroke through onChange", () => {
    const onChange = vi.fn();
    render(<QuestionScoreInput id="p" value="5" onChange={onChange} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "配分" }), { target: { value: "7.5" } });
    expect(onChange).toHaveBeenCalledWith("7.5");
  });

  it("keeps the committed score while it saves", async () => {
    let finish: () => void = () => {};
    const onCommit = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { input } = renderInput(onCommit);
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("20");
    await act(async () => finish());
  });

  it("goes back to the saved score when the save fails", async () => {
    const onCommit = vi.fn().mockRejectedValue(new Error("nope"));
    const { input } = renderInput(onCommit);
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue("10"));
  });
});
