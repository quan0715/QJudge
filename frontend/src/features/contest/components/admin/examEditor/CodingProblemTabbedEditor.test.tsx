import { render, screen, within } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PROBLEM_FORM_VALUES,
  type ProblemFormSchema,
} from "@/features/problems/forms/problemFormSchema";
import CodingProblemTabbedEditor from "./CodingProblemTabbedEditor";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string, values?: Record<string, string>) =>
      fallback === undefined
        ? key === "questionType.label.coding"
          ? "程式題"
          : key
        : fallback.replace(/\{\{(\w+)\}\}/g, (_, name) => values?.[name] ?? ""),
  }),
}));
const autoSave = vi.hoisted(() => ({ globalStatus: "idle" as string }));
vi.mock("@/features/problems/contexts/ProblemEditContext", () => ({
  useProblemEdit: () => ({ autoSave }),
}));
vi.mock("./CodingContentTab", () => ({ default: () => <p>content tab body</p> }));
vi.mock("./CodingTitleField", () => ({
  default: () => <input aria-label="題目標題" defaultValue="Sum" />,
}));
vi.mock("@/features/problems/components/edit/problemForm/sections/TestCasesSection", () => ({
  default: () => <p>test cases body</p>,
}));
vi.mock("@/features/problems/components/edit/problemForm/sections/BasicInfoSection", () => ({
  default: ({ hideContentFields }: { hideContentFields?: boolean }) => (
    <p>basic info {hideContentFields ? "without content fields" : "with content fields"}</p>
  ),
}));
vi.mock("@/features/problems/components/edit/problemForm/sections/LanguageConfigSection", () => ({
  default: () => <p>languages body</p>,
}));
vi.mock("@/features/question-banks/components/SaveToBankModal", () => ({ SaveToBankModal: () => null }));

function Harness({ search = "", listSaveStatus, bankName }: { search?: string; bankName?: string; listSaveStatus?: "idle" | "saving" | "saved" | "error" }) {
  const form = useForm<ProblemFormSchema>({ defaultValues: { ...DEFAULT_PROBLEM_FORM_VALUES, title: "Sum" } });
  return (
    <MemoryRouter initialEntries={[`/compose${search}`]}>
      <FormProvider {...form}>
        <CodingProblemTabbedEditor
          contestProblemId="cp1"
          orderLabel="A"
          score={10}
          difficulty="easy"
          contestBinding={{ sourceBank: bankName ? { id: "bank", name: bankName } : null, sourceMode: "manual" }}
          problemId="p1"
          onDelete={vi.fn()}
          listSaveStatus={listSaveStatus}
        />
      </FormProvider>
    </MemoryRouter>
  );
}

describe("CodingProblemTabbedEditor", () => {
  it("shows 題目, 評分, 設定 tabs for a coding problem", () => {
    render(<Harness />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["題目", "評分", "設定"]);
    expect(screen.getByText("content tab body")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "預覽" })).toBeNull();
  });

  it("puts test cases on the grading tab", () => {
    render(<Harness search="?edit_tab=grading" />);
    expect(screen.getByText("test cases body")).toBeInTheDocument();
  });

  it("settings tab omits title and hint", () => {
    render(<Harness search="?edit_tab=settings" />);
    expect(screen.getByText("basic info without content fields")).toBeInTheDocument();
    expect(screen.getByText("languages body")).toBeInTheDocument();
  });

  it("edits the title and shows the difficulty in the header", () => {
    render(<Harness />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/^A\./);
    expect(within(heading).getByRole("textbox", { name: "題目標題" })).toHaveValue("Sum");
    expect(screen.getByText("Easy")).toBeInTheDocument();
  });

  it("keeps difficulty neutral and exposes the complete source bank name", () => {
    const bankName = "資料結構與演算法 · 期中考進階題庫";
    render(<Harness bankName={bankName} />);
    expect(screen.getByText("Easy")).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByTitle(bankName)).toHaveTextContent(bankName);
    expect(screen.getByTitle(bankName).closest('[data-variant="block"]')).toBeInTheDocument();
  });

  it("shows a failed list save even after a field has saved", () => {
    autoSave.globalStatus = "saved";
    render(<Harness listSaveStatus="error" />);
    expect(screen.getByRole("alert")).toHaveTextContent("儲存失敗");
    autoSave.globalStatus = "idle";
  });
});
