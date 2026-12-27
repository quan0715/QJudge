import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ExamQuestion } from "@/core/entities/contest.entity";
import {
  toFormState,
  type QuestionFormState,
} from "@/features/contest/components/admin/examEditor/examQuestionFormModel";
import i18n from "@/i18n";
import type { OpenFinding, QuestionField } from "../../domain/findings";
import { QuestionFields, type QuestionFieldsProps } from "./QuestionFields";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

const formOf = (overrides: Partial<ExamQuestion> = {}) =>
  toFormState({
    id: "q1",
    contestId: "c1",
    questionType: "single_choice",
    prompt: "Prompt",
    options: ["Alpha", "Beta", "Gamma"],
    correctAnswer: 1,
    explanation: "Why",
    score: 10,
    order: 0,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  });

function renderFields(form: QuestionFormState, props: Partial<QuestionFieldsProps> = {}) {
  let latest = form;
  function Harness() {
    const [value, setValue] = useState(form);
    return (
      <QuestionFields
        form={value}
        onChange={(update) => {
          latest = update(value);
          setValue(latest);
        }}
        locked={false}
        allowEmptyAnswer
        {...props}
      />
    );
  }
  const { container } = render(<Harness />);
  const texts = (selector: "del" | "ins", root: Element = container) =>
    [...root.querySelectorAll(selector === "ins" ? "[role=insertion]" : selector)].map((node) => node.textContent);
  return { value: () => latest, texts };
}
const field = (name: string) => screen.getByRole("region", { name });

describe("differences", () => {
  it("are not marked without an original", () => {
    const { texts } = renderFields(formOf());
    expect(texts("del")).toEqual([]);
    expect(texts("ins")).toEqual([]);
  });

  it("shows the original next to what replaces it", () => {
    const { texts } = renderFields({ ...formOf(), prompt: "New prompt", score: "6" }, { original: formOf() });
    expect(texts("del", field("題目"))).toEqual(["原本 Prompt"]);
    expect(texts("ins", field("題目"))[0]).toContain("改為 New prompt");
    expect(texts("del")).toContain("原本 10");
    expect(texts("del", field("詳解"))).toEqual([]);
    expect(texts("del", field("選項與答案"))).toEqual([]);
  });

  it("names the correct options by letter when the type changes", () => {
    const { texts } = renderFields(formOf({ questionType: "multiple_choice", correctAnswer: [0, 2] }), {
      original: formOf({ correctAnswer: 0 }),
    });
    expect(texts("del", field("選項與答案"))).toEqual(["原本 A"]);
    expect(texts("ins", field("選項與答案"))).toEqual(["改為 A, C"]);
    expect(texts("del")).toContain("原本 單選題");
    expect(screen.getByRole("checkbox", { name: "C 是正確答案" })).toBeChecked();
  });

  it("shows the current answer when a choice becomes a written question", () => {
    const { texts } = renderFields(formOf({ questionType: "short_answer", options: [], correctAnswer: "42" }), {
      original: formOf(),
    });
    expect(texts("del", field("參考答案"))).toEqual(["原本 B"]);
    expect(texts("ins", field("參考答案"))[0]).toContain("改為 42");
  });

  it("shows changed and removed options", () => {
    const { texts } = renderFields({ ...formOf(), options: ["Alpha", "Better"] }, { original: formOf() });
    expect(texts("del", field("選項與答案"))).toEqual(["原本 Beta", "原本 Gamma"]);
    expect(texts("ins", field("選項與答案"))).toEqual([expect.stringContaining("改為 Better")]);
  });

  it("does not show an answer as changed when only an option is", () => {
    const { texts } = renderFields({ ...formOf(), options: ["Alpha", "Beta", "Delta"] }, { original: formOf() });
    expect(texts("del", field("選項與答案"))).toEqual(["原本 Gamma"]);
    expect(within(field("選項與答案")).queryByText("正確答案")).not.toBeInTheDocument();
  });

  it("does not show an option as changed when only the answer is", () => {
    const { texts } = renderFields(formOf({ correctAnswer: 2 }), { original: formOf() });
    expect(texts("del", field("選項與答案"))).toEqual(["原本 B"]);
    expect(texts("ins", field("選項與答案"))).toEqual(["改為 C"]);
  });

  it("does not show a written answer as changed when only the type is", () => {
    const written = { options: [], correctAnswer: "Key" };
    const { texts } = renderFields(formOf({ ...written, questionType: "essay" }), {
      original: formOf({ ...written, questionType: "short_answer" }),
    });
    expect(texts("del", field("參考答案"))).toEqual([]);
    expect(texts("ins", field("參考答案"))).toEqual([]);
    expect(texts("del")).toHaveLength(1);
  });

  it("marks an option that was added", () => {
    const { texts } = renderFields(
      { ...formOf(), options: ["Alpha", "Beta", "Gamma", "Delta"] },
      { original: formOf() },
    );
    expect(texts("del", field("選項與答案"))).toEqual([]);
    expect(texts("ins", field("選項與答案"))).toEqual([expect.stringContaining("改為 Delta")]);
  });

  it("renders the old text of an option like the new one", async () => {
    renderFields({ ...formOf(), options: ["Alpha", "$n^3$"] }, {
      original: formOf({ options: ["Alpha", "$n^2$", "$n^4$"] }),
    });
    // The markdown renderer loads KaTeX on demand.
    await waitFor(() => {
      const before = field("選項與答案").querySelectorAll("del");
      expect(before).toHaveLength(2);
      for (const node of before) expect(node.querySelector(".katex")).not.toBeNull();
    });
  });

  it("reads the score in the order label, old value, new value", () => {
    renderFields({ ...formOf(), score: "6" }, { original: formOf() });
    const area = document.querySelector('[data-field="score"]')!;
    expect(area.textContent).toMatch(/^配分原本 10/);
    const input = screen.getByRole("spinbutton", { name: "配分" });
    expect(area.querySelector("del")!.compareDocumentPosition(input)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each([
    ["with an original", formOf()],
    ["in the manual editor", undefined],
  ])("has one label for the score, which leads to its input, %s", (_case, original) => {
    renderFields({ ...formOf(), score: "6" }, { original });
    const label = within(document.querySelector<HTMLElement>('[data-field="score"]')!).getByText("配分");
    expect((label as HTMLLabelElement).control).toBe(screen.getByRole("spinbutton", { name: "配分" }));
  });
});

describe("typing with an original", () => {
  const written = formOf({ questionType: "essay", options: [], correctAnswer: "Key" });

  it.each([
    ["題目", formOf(), "Prompt"],
    ["詳解", formOf(), "Why"],
    ["參考答案", written, "Key"],
  ])("keeps the box of %s open and focused", (name, original, before) => {
    const { texts } = renderFields(original, { original });
    fireEvent.click(screen.getByRole("button", { name: `編輯文字：${name}` }));
    const box = screen.getByRole("textbox", { name });
    box.focus();
    for (const value of ["Something else", before, "Again"]) {
      fireEvent.change(box, { target: { value } });
      expect(screen.getByRole("textbox", { name })).toBe(box);
      expect(box).toHaveFocus();
      expect(texts("del", field(name))).toEqual(value === before ? [] : [`原本 ${before}`]);
      expect(within(field(name)).queryAllByRole("insertion")).toHaveLength(value === before ? 0 : 1);
    }
  });
});

describe("skipping", () => {
  it("offers it for changed blocks and lets a skipped one come back", () => {
    const onToggleSkipped = vi.fn();
    renderFields({ ...formOf(), score: "6" }, { original: formOf(), skipped: ["prompt"], onToggleSkipped });
    fireEvent.click(screen.getByRole("button", { name: "略過配分" }));
    fireEvent.click(screen.getByRole("button", { name: "恢復題目" }));
    expect(onToggleSkipped.mock.calls).toEqual([["score"], ["prompt"]]);
    expect(screen.queryByRole("button", { name: /詳解$/ })).toHaveAccessibleName("編輯文字：詳解");
  });
});

describe("errors", () => {
  it("are shown at their block, also when it did not change", () => {
    renderFields(formOf(), { original: formOf(), errors: { answer: "Pick an answer", prompt: "Write something" } });
    expect(within(field("選項與答案")).getByRole("alert")).toHaveTextContent("Pick an answer");
    expect(within(field("選項與答案")).getByRole("radio", { name: "B 是正確答案" })).toBeChecked();
    expect(within(field("題目")).getByRole("alert")).toHaveTextContent("Write something");
  });
});

describe("findings", () => {
  const finding = (name: QuestionField, message: string): OpenFinding => ({
    source: "agent",
    questionId: "q1",
    field: name,
    message,
  });

  it("stand at their field with a mark that has a name, and are no errors", () => {
    renderFields(formOf(), {
      findings: [
        finding("prompt", "Unclear"),
        finding("options", "Two are the same"),
        finding("score", "Too high"),
        { source: "check", questionId: "q1", field: "correct_answer", checkKind: "missingAnswer" },
      ],
    });
    expect(field("題目")).toHaveTextContent("Unclear");
    expect(field("選項與答案")).toHaveTextContent("Two are the same未設定正確答案");
    expect(field("詳解")).not.toContainElement(screen.getByText("Too high"));
    expect(screen.getAllByRole("img", { name: "需要處理" })).toHaveLength(4);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("come right below the heading of a block", () => {
    renderFields(formOf(), {
      findings: [finding("prompt", "Unclear"), finding("options", "Two are the same"), finding("explanation", "Wrong")],
    });
    for (const [name, message] of [["題目", "Unclear"], ["選項與答案", "Two are the same"], ["詳解", "Wrong"]]) {
      expect(field(name).children[1]).toHaveTextContent(message);
    }
  });

  it("stay beside an error of the same field", () => {
    renderFields(formOf(), { findings: [finding("prompt", "Unclear")], errors: { prompt: "Write something" } });
    expect(within(field("題目")).getByRole("alert")).toHaveTextContent(/^Write something$/);
    expect(field("題目")).toHaveTextContent("Unclear");
  });
});

describe("the answer", () => {
  it("follows the question to another type", async () => {
    const { value } = renderFields(formOf());
    fireEvent.click(screen.getByRole("button", { name: "單選題" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "多選題" }));
    expect(value()).toMatchObject({ questionType: "multiple_choice", multiAnswerIndexes: ["1"] });
    fireEvent.click(screen.getByRole("checkbox", { name: "A 是正確答案" }));
    expect(value().multiAnswerIndexes).toEqual(["0", "1"]);
  });

  it("cannot be emptied when it has to stay", () => {
    renderFields(formOf({ questionType: "multiple_choice", correctAnswer: [2] }), {
      allowEmptyAnswer: false,
    });
    expect(screen.getByRole("checkbox", { name: "C 是正確答案" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "刪除選項 C" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "刪除選項 A" })).toBeInTheDocument();
  });

  it("is written beside its document when no editor is offered for it", () => {
    renderFields(
      formOf({ questionType: "essay", options: [], correctAnswer: "Plain", answerFormat: "open_document" }),
    );
    expect(screen.getByRole("button", { name: "編輯文字：參考答案" })).toBeInTheDocument();
  });

  it("keeps the options of a true or false question", () => {
    renderFields(formOf({ questionType: "true_false", options: ["True", "False"], correctAnswer: 0 }));
    expect(screen.queryByRole("button", { name: "新增選項" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^刪除選項/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "編輯文字：選項 A" })).not.toBeInTheDocument();
  });
});
