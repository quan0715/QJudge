import { act, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProblemEditProvider } from "@/features/problems/contexts/ProblemEditProvider";
import {
  DEFAULT_PROBLEM_FORM_VALUES,
  type ProblemFormSchema,
} from "@/features/problems/forms/problemFormSchema";
import CodingContentTab from "./CodingContentTab";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values?: Record<string, string>) =>
      fallback.replace(/\{\{(\w+)\}\}/g, (_, key) => values?.[key] ?? ""),
  }),
}));
vi.mock("@/shared/ui/markdown/MarkdownRenderer", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));

function Harness({ write }: { write: (field: string, value: unknown) => Promise<unknown> }) {
  const form = useForm<ProblemFormSchema>({
    defaultValues: {
      ...DEFAULT_PROBLEM_FORM_VALUES,
      title: "Save Xiao Bai",
      translationZh: { ...DEFAULT_PROBLEM_FORM_VALUES.translationZh, description: "Sum the donations" },
      testCases: [
        { input: "3\n1 2 3", output: "6", isSample: true },
        { input: "secret", output: "hidden", isSample: false },
      ],
    },
  });
  return (
    <FormProvider {...form}>
      <ProblemEditProvider target="test" write={write}>
        <CodingContentTab />
      </ProblemEditProvider>
    </FormProvider>
  );
}

afterEach(() => vi.useRealTimers());

describe("CodingContentTab", () => {
  it("renders description as formatted text until edited", () => {
    render(<Harness write={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.getByText("Sum the donations")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "題目描述" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "編輯文字：題目描述" })[0]);
    expect(screen.getByRole("textbox", { name: "題目描述" })).toHaveValue("Sum the donations");
  });

  it("formats selected text in fullscreen and returns to the rendered problem", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const view = render(<Harness write={write} />);
    fireEvent.click(screen.getAllByRole("button", { name: "編輯文字：題目描述" })[0]);
    expect(screen.queryByRole("tab", { name: "預覽" })).toBeNull();
    const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "題目描述" });
    input.setSelectionRange(0, 3);
    fireEvent.click(screen.getByRole("button", { name: "全螢幕" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "粗體" }));
    fireEvent.click(screen.getByRole("button", { name: "離開全螢幕" }));
    expect(screen.getByRole("textbox", { name: "題目描述" })).toHaveValue("**Sum** the donations");
    fireEvent.click(screen.getByRole("button", { name: "顯示排版：題目描述" }));
    expect(screen.getByText("**Sum** the donations")).toBeVisible();
    await act(async () => view.unmount());
    expect(write).toHaveBeenCalledWith("translationZh.description", "**Sum** the donations");
  });

  it("autosaves description edits", async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockResolvedValue(undefined);
    render(<Harness write={write} />);
    fireEvent.click(screen.getAllByRole("button", { name: "編輯文字：題目描述" })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "題目描述" }), { target: { value: "Add them up" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(write).toHaveBeenCalledWith("translationZh.description", "Add them up");
  });

  it("saves a pending edit when the editor closes", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const view = render(<Harness write={write} />);
    fireEvent.click(screen.getAllByRole("button", { name: "編輯文字：題目描述" })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "題目描述" }), { target: { value: "Quick edit" } });
    await act(async () => view.unmount());
    expect(write).toHaveBeenCalledWith("translationZh.description", "Quick edit");
  });

  it("leaves the title to the header", () => {
    render(<Harness write={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.queryByRole("textbox", { name: "題目標題" })).toBeNull();
  });

  it("shows samples read-only and hides hidden cases", () => {
    render(<Harness write={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.getByRole("heading", { name: "範例測試 1" })).toBeVisible();
    expect(screen.getByText("輸入").nextElementSibling).toHaveTextContent("3 1 2 3");
    expect(screen.getByText("輸出").nextElementSibling).toHaveTextContent("6");
    expect(screen.queryByText("hidden")).toBeNull();
    expect(screen.queryByRole("textbox", { name: /範例/ })).toBeNull();
  });
});
