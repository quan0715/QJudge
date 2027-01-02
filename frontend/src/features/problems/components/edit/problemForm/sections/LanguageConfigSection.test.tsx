import "@/i18n";
vi.unmock("react-i18next");
import { fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm, type UseFormReturn } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import LanguageConfigSection from "./LanguageConfigSection";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/shared/ui/editor/EditorReady", () => ({ EditorReady: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@monaco-editor/react", () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="範本" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));
vi.mock("@/features/problems/contexts/ProblemEditContext", () => ({
  useProblemEdit: () => ({ handleFieldChange: save }),
}));

type Form = UseFormReturn<ProblemFormSchema>;

function Harness({ configs, onForm }: { configs: ProblemFormSchema["languageConfigs"]; onForm: (form: Form) => void }) {
  const form = useForm<ProblemFormSchema>({
    defaultValues: { languageConfigs: configs, forbiddenKeywords: [], requiredKeywords: [] } as unknown as ProblemFormSchema,
  });
  onForm(form);
  return (
    <FormProvider {...form}>
      <LanguageConfigSection />
    </FormProvider>
  );
}

describe("LanguageConfigSection", () => {
  it("does not add a language entry for a language the question has no config for", () => {
    let form!: Form;
    render(<Harness configs={[{ language: "python", isEnabled: true, templateCode: "" }]} onForm={(f) => { form = f; }} />);

    expect(screen.getAllByText("C++").length).toBeGreaterThan(0);
    expect(form.getValues("languageConfigs")).toEqual([{ language: "python", isEnabled: true, templateCode: "" }]);
  });

  it("adds one complete entry when a missing language is turned on", () => {
    let form!: Form;
    render(<Harness configs={[{ language: "python", isEnabled: true, templateCode: "" }]} onForm={(f) => { form = f; }} />);

    fireEvent.click(screen.getByRole("button", { name: /C\+\+/ }));
    fireEvent.click(document.getElementById("lang-toggle-cpp")!);

    const configs = form.getValues("languageConfigs");
    expect(configs).toHaveLength(2);
    expect(configs[1]).toMatchObject({ language: "cpp", isEnabled: true });
  });

  it("preserves template code and ignores Enter during input method composition", () => {
    const cpp = { language: "cpp", isEnabled: false, templateCode: "int main() {}" };
    render(<Harness configs={[cpp]} onForm={() => {}} />);
    const trigger = screen.getByRole("button", { name: /C\+\+/ });
    fireEvent.click(trigger);
    const toggle = document.getElementById("lang-toggle-cpp")!;
    fireEvent.click(toggle);
    expect(save).toHaveBeenLastCalledWith("languageConfigs", [{ ...cpp, isEnabled: true }]);
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(document.getElementById("lang-toggle-cpp")).toBe(toggle);
    fireEvent.click(toggle);
    expect(save).toHaveBeenLastCalledWith("languageConfigs", [cpp]);
    save.mockClear();
    expect(screen.queryByRole("textbox", { name: "禁止使用" })).toBeNull();
    const forbidden = screen.getByRole("button", { name: /禁止使用/ });
    fireEvent.click(forbidden);
    const input = screen.getByRole("textbox", { name: "禁止使用" });
    fireEvent.change(input, { target: { value: " exec " } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(save).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(save).toHaveBeenCalledExactlyOnceWith("forbiddenKeywords", ["exec"]);
    fireEvent.click(forbidden);
    expect(forbidden).toHaveTextContent("exec");
    fireEvent.click(forbidden);
    fireEvent.click(screen.getByRole("button", { name: "移除 exec" }));
    expect(save).toHaveBeenLastCalledWith("forbiddenKeywords", []);
  });

  it("keeps a long keyword readable with a focusable remove action in its own rule", () => {
    render(<Harness configs={[]} onForm={() => {}} />);
    const keyword = "a_very_long_forbidden_function_identifier";
    fireEvent.click(screen.getByRole("button", { name: /禁止使用/ }));
    const input = screen.getByRole("textbox", { name: "禁止使用" });
    fireEvent.change(input, { target: { value: keyword } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTitle(keyword)).toHaveTextContent(keyword);
    const remove = screen.getByRole("button", { name: `移除 ${keyword}` });
    remove.focus();
    expect(remove).toHaveFocus();
    fireEvent.click(remove);
    expect(save).toHaveBeenLastCalledWith("forbiddenKeywords", []);
    expect(screen.queryByTitle(keyword)).not.toBeInTheDocument();
  });

  it("queues template edits only on change and retains them after closing the accordion", () => {
    const cpp = { language: "cpp", isEnabled: true, templateCode: "int main() {}" };
    save.mockClear();
    render(<Harness configs={[cpp]} onForm={() => {}} />);
    const trigger = screen.getByRole("button", { name: /C\+\+/ });
    fireEvent.click(trigger);
    const editor = screen.getByRole("textbox", { name: "範本" });
    fireEvent.blur(editor);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: "int main() {return 0;}" } });
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole("textbox", { name: "範本" })).toHaveValue("int main() {return 0;}");
    expect(save).toHaveBeenCalledExactlyOnceWith("languageConfigs", [{ ...cpp, templateCode: "int main() {return 0;}" }]);
  });
});
