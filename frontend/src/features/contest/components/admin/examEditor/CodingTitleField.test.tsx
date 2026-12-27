import { act, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProblemEditProvider } from "@/features/problems/contexts/ProblemEditProvider";
import {
  DEFAULT_PROBLEM_FORM_VALUES,
  type ProblemFormSchema,
} from "@/features/problems/forms/problemFormSchema";
import CodingTitleField from "./CodingTitleField";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

function Harness({ write }: { write: (field: string, value: unknown) => Promise<unknown> }) {
  const form = useForm<ProblemFormSchema>({
    defaultValues: { ...DEFAULT_PROBLEM_FORM_VALUES, title: "Save Xiao Bai" },
  });
  return (
    <FormProvider {...form}>
      <ProblemEditProvider target="test" write={write}>
        <CodingTitleField />
      </ProblemEditProvider>
    </FormProvider>
  );
}

afterEach(() => vi.useRealTimers());

describe("CodingTitleField", () => {
  it("does not write an untouched title on blur", async () => {
    const write = vi.fn();
    render(<Harness write={write} />);
    const input = screen.getByRole("textbox", { name: "題目標題" });
    await act(async () => { fireEvent.focus(input); fireEvent.blur(input); });
    expect(write).not.toHaveBeenCalled();
  });

  it("autosaves title edits", async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockResolvedValue(undefined);
    render(<Harness write={write} />);
    const input = screen.getByRole("textbox", { name: "題目標題" });
    expect(input).toHaveValue("Save Xiao Bai");
    fireEvent.change(input, { target: { value: "Help Xiao Bai" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(write).toHaveBeenCalledWith("title", "Help Xiao Bai");
  });
});
