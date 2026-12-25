import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { expect, it, vi } from "vitest";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import i18n from "@/i18n";
import TestCasesSection from "./TestCasesSection";

vi.unmock("react-i18next");

const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/problems/contexts/ProblemEditContext", () => ({
  useProblemEdit: () => ({ handleFieldChange: save }),
}));

const initial = {
  input: "", output: "42", isSample: true, isHidden: false, weightPercent: 80, explanation: "Example",
};

function Harness() {
  const form = useForm<ProblemFormSchema>({ defaultValues: { testCases: [initial] } });
  return <FormProvider {...form}><TestCasesSection /></FormProvider>;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("commits current values, preserves metadata and keeps sample and hidden mutually exclusive", () => {
  save.mockClear();
  render(<Harness />);
  expect(screen.getByText(/佔比合計 80%/)).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "測資配分：範例 80%、公開 0%、隱藏 0%、未分配 20%" })).toBeInTheDocument();
  expect(screen.queryByText("完整")).toBeNull();
  expect(screen.getByText("#1")).toBeInTheDocument();
  expect(screen.getByText("範例").querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  click("編輯 #1");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("編輯 #1")).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("radio", { name: /^隱藏/ }));
  fireEvent.change(dialog.getByRole("spinbutton"), { target: { value: "100" } });
  expect(dialog.getByRole("slider")).toHaveValue("100");
  click("儲存");
  expect(save).toHaveBeenLastCalledWith("testCases", [{ ...initial, isSample: false, isHidden: true, weightPercent: 100 }]);
  expect(screen.getByText("佔比合計 100%")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "測資配分：範例 0%、公開 0%、隱藏 100%" })).toBeInTheDocument();
});

it("cancels drafts, accepts empty stdin and saves the updated list on add and delete", () => {
  save.mockClear();
  render(<Harness />);
  click("新增測試案例");
  expect(screen.getByRole("button", { name: "儲存" })).toBeDisabled();
  click("取消");
  expect(save).not.toHaveBeenCalled();
  click("新增測試案例");
  fireEvent.change(screen.getByRole("textbox", { name: /預期輸出/ }), { target: { value: "hello" } });
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "20" } });
  click("儲存");
  expect(save).toHaveBeenLastCalledWith("testCases", [
    initial, { input: "", output: "hello", isHidden: false, isSample: false, weightPercent: 20 },
  ]);
  expect(screen.getByText("佔比合計 100%")).toBeInTheDocument();
  click("刪除 #2");
  expect(save).toHaveBeenLastCalledWith("testCases", [initial]);
  click("刪除 #1");
  expect(save).toHaveBeenLastCalledWith("testCases", []);
  expect(screen.queryByRole("img", { name: /測資配分/ })).toBeNull();
  expect(screen.getByText("尚無測試案例")).toBeInTheDocument();
});

it("adds weights within a type and reports excess without normalizing the labels", () => {
  render(<Harness />);
  click("新增測試案例");
  fireEvent.change(screen.getByRole("textbox", { name: /預期輸出/ }), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("radio", { name: /^範例/ }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "30" } });
  click("儲存");
  expect(screen.getByText("超出 10%")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "測資配分：範例 110%、公開 0%、隱藏 0%" })).toBeInTheDocument();
});

it.each(["zh-TW", "en", "ja", "ko"])("uses %s for both test case fields", async (language) => {
  await i18n.changeLanguage(language);
  try {
    const t = i18n.getFixedT(language, "problem");
    render(<Harness />);
    click(t("cases.add"));
    const dialog = within(screen.getByRole("dialog"));
    for (const type of ["sample", "public", "hidden"]) {
      expect(dialog.getByText(t(`cases.${type}Hint`))).toBeVisible();
    }
    expect(dialog.getByRole("textbox", { name: t("sample.input") })).toHaveAccessibleDescription(t("cases.inputHint"));
    expect(dialog.getByRole("textbox", { name: t("cases.output") })).toHaveAccessibleDescription(
      `${t("cases.outputHint")} ${t("cases.required")}`,
    );
  } finally {
    cleanup();
    await i18n.changeLanguage("zh-TW");
  }
});
