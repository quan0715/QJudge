import { useEffect, useRef } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import { ToastProvider } from "@/shared/contexts";
import { ConfirmModal } from "@/shared/ui/modal";
import { createExamServer, examQuestion, type ExamServerOptions } from "../../__stories__/examServer.fixtures";
import { QuestionCarryoverContext, type QuestionCarryover } from "../../contexts/agentSession";
import { useWorkspace, type Workspace, type WorkspaceHandle } from "../../hooks/useWorkspace";
import { WorkspacePane } from "./WorkspacePane";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

let workspace: Workspace;
let goBack: () => void;
let goTo: (path: string) => void;
let address = "";

function Page() {
  const editorRef = useRef<WorkspaceHandle>(null);
  const current = useWorkspace(editorRef);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    workspace = current;
    goBack = () => navigate(-1);
    goTo = (path) => navigate(path);
    address = location.pathname + location.search;
  });
  return (
    <>
      {current.examId && <WorkspacePane workspace={current} findings={[]} navigation={null} editorRef={editorRef} />}
      <ConfirmModal {...current.confirmProps} />
    </>
  );
}

async function renderWorkspace(options: ExamServerOptions = {}, path = "/agent?exam=c1&question=q1") {
  const server = createExamServer(options);
  vi.stubGlobal("fetch", server.fetch);
  const carryover: { current: QuestionCarryover } = {
    current: { settled: Promise.resolve(), changes: new Map(), place: null },
  };
  const page = (generation: number) => (
    <ToastProvider>
      <QuestionCarryoverContext.Provider value={carryover}>
        <MemoryRouter initialEntries={["/agent", path]}>
          <Routes>
            <Route path="/agent" element={<Page key={generation} />} />
            <Route path="*" element={<p>Another page</p>} />
          </Routes>
        </MemoryRouter>
      </QuestionCarryoverContext.Provider>
    </ToastProvider>
  );
  let generation = 0;
  const { rerender, unmount } = render(page(generation));
  await screen.findByRole("button", { name: "關閉" });
  await waitFor(() => expect(screen.queryByText("載入中")).not.toBeInTheDocument());
  /** Replaces the page, as reloading the conversation does. */
  const replacePage = () => {
    generation += 1;
    rerender(page(generation));
  };
  return { server, replacePage, leavePage: unmount };
}

const strip = () => screen.getByRole("navigation", { name: "題目" });
const questionButton = (label: string) => within(strip()).getByRole("button", { name: `第 ${label} 題` });
const shownQuestion = () => within(strip()).getByRole("button", { current: "page" });
const score = () => screen.getByRole("spinbutton", { name: "配分" });
const field = (name: string) => screen.getByRole("region", { name });
const savePanel = () => screen.queryByRole("region", { name: "儲存變更" });

/** Opens a text and replaces it. */
function typeInto(name: string, value: string) {
  const opener = screen.queryByRole("button", { name: `編輯文字：${name}` });
  if (opener) fireEvent.click(opener);
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
}
const typeScore = (value: string) => fireEvent.change(score(), { target: { value } });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const two = [examQuestion("q1"), examQuestion("q2", { prompt: "Second prompt" })];
const answered: ExamServerOptions = {
  contest: { has_exam_attempts: true },
  questions: two,
  answers: [
    { question_id: "q1", score: 10 },
    { question_id: "q1", score: 0 },
  ],
};

describe("a question", () => {
  it("shows everything on one page", async () => {
    await renderWorkspace();
    expect(screen.getByRole("button", { name: "單選題" })).toBeInTheDocument();
    expect(score()).toHaveValue(10);
    expect(within(field("題目")).getByText("Prompt q1")).toBeInTheDocument();
    expect(within(field("選項與答案")).getByText("Beta")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "B 是正確答案" })).toBeChecked();
    expect(within(field("詳解")).getByText("Explanation q1")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("numbers grouped questions as the paper does", async () => {
    await renderWorkspace({
      questions: [
        examQuestion("q1"),
        examQuestion("a", { group_id: "g" }),
        examQuestion("b", { group_id: "g" }),
        examQuestion("q3"),
      ],
    });
    expect(within(strip()).getAllByRole("button").map((button) => button.textContent)).toEqual(["1", "2(a)", "2(b)", "3"]);
  });

  it("shows what a group's questions share, but not beside other questions", async () => {
    await renderWorkspace({
      questions: [examQuestion("q1"), examQuestion("a", { group_id: "g" }), examQuestion("b", { group_id: "g" })],
      groups: [{ id: "g", title: "Trees", shared_stem_markdown: "Look at **this tree**." }],
    });
    expect(screen.queryByRole("region", { name: "題組" })).not.toBeInTheDocument();
    for (const label of ["2(a)", "2(b)"]) {
      // Selection waits for the editor to flush before updating the route.
      await act(async () => {
        fireEvent.click(questionButton(label));
      });
      expect(shownQuestion()).toBe(questionButton(label));
      const group = screen.getByRole("region", { name: "題組" });
      expect(within(group).getByRole("heading", { name: "Trees" })).toBeInTheDocument();
      expect(within(group).getByText("this tree")).toBeInTheDocument();
      expect(within(group).queryByRole("button")).not.toBeInTheDocument();
    }
  });

  it("goes to the previous and next question with the arrow keys", async () => {
    await renderWorkspace({ questions: two });
    questionButton("1").focus();
    fireEvent.keyDown(questionButton("1"), { key: "ArrowRight" });
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(questionButton("2")).toHaveFocus();
    fireEvent.keyDown(questionButton("2"), { key: "ArrowRight" });
    fireEvent.keyDown(questionButton("2"), { key: "ArrowLeft" });
    expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
    expect(questionButton("1")).toHaveFocus();
  });

  it.each(["altKey", "ctrlKey", "metaKey", "shiftKey"])("leaves an arrow key with %s to the browser", async (modifier) => {
    await renderWorkspace({ questions: two });
    questionButton("1").focus();
    const isLeftAlone = fireEvent.keyDown(questionButton("1"), { key: "ArrowRight", [modifier]: true });
    expect(isLeftAlone).toBe(true);
    expect(questionButton("1")).toHaveFocus();
  });

  it("shows a document answer as read-only beside the plain texts and links to the exam editor", async () => {
    const text = (value: string) => ({
      version: 1 as const,
      nodes: [{ type: "paragraph" as const, children: [{ type: "text" as const, text: value }] }],
    });
    await renderWorkspace({
      questions: [
        examQuestion("q1", {
          question_type: "essay",
          options: [],
          answer_format: "open_document",
          correct_answer: "Plain answer",
          explanation: "Plain explanation",
          reference_answer_document: text("Document answer"),
          explanation_document: text("Document explanation"),
        }),
      ],
    });
    for (const [name, document, plain] of [
      ["參考答案", "Document answer", "Plain answer"],
      ["詳解", "Document explanation", "Plain explanation"],
    ]) {
      expect(within(field(name)).getByText(document)).toBeInTheDocument();
      expect(within(field(name)).getByText(plain)).toBeInTheDocument();
      expect(within(field(name)).queryByRole("textbox")).not.toBeInTheDocument();
      expect(within(field(name)).queryByRole("button")).not.toBeInTheDocument();
      expect(within(field(name)).getByRole("link", { name: "在題目編輯頁修改" })).toHaveAttribute(
        "href",
        "/classrooms/room-1/contest/c1/admin/compose?edit_item=q1",
      );
    }
  });
});

describe("the exam", () => {
  it("links its name to this question in the exam editor", async () => {
    await renderWorkspace({ questions: two }, "/agent?exam=c1&question=q2");
    expect(screen.getByRole("link", { name: "期中考" })).toHaveAttribute(
      "href",
      "/classrooms/room-1/contest/c1/admin/compose?edit_item=q2",
    );
  });

  it("shows only its name when it has no classroom", async () => {
    await renderWorkspace({ contest: { bound_classroom_id: null } });
    expect(screen.getByRole("heading", { name: "期中考" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("opens at the question in the address", async () => {
    await renderWorkspace({ questions: two }, "/agent?exam=c1&question=q2");
    expect(shownQuestion()).toBe(questionButton("2"));
  });

  it("opens at the first question when the one in the address is gone", async () => {
    await renderWorkspace({ questions: two }, "/agent?exam=c1&question=deleted");
    expect(shownQuestion()).toBe(questionButton("1"));
    await waitFor(() => expect(address).toBe("/agent?exam=c1&question=q1"));
  });

  it("can have no questions", async () => {
    await renderWorkspace({ questions: [] }, "/agent?exam=c1");
    expect(screen.getByText("這份考卷沒有題目")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("can be closed when it cannot be opened", async () => {
    await renderWorkspace({}, "/agent?exam=missing");
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    await waitFor(() => expect(address).toBe("/agent"));
    expect(screen.queryByText("無法開啟這場考試")).not.toBeInTheDocument();
  });

  it("can be loaded again when it cannot be opened", async () => {
    const { server } = await renderWorkspace({ contest: { contest_type: "coding" } });
    const reload = await screen.findByRole("button", { name: "重新載入" });
    server.state.contest.contest_type = "paper_exam";
    fireEvent.click(reload);
    expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
  });
});

describe("saving by itself", () => {
  it("saves once, a second after the last change, and only what changed", async () => {
    const { server } = await renderWorkspace();
    vi.useFakeTimers();
    typeInto("題目", "First");
    await wait(600);
    typeInto("題目", "Second");
    await wait(999);
    expect(server.saves).toEqual([]);
    await wait(1);
    await wait(3000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Second" } }]);
  });

  it("does not disturb the text being typed", async () => {
    const { server } = await renderWorkspace();
    vi.useFakeTimers();
    typeInto("題目", "First");
    const box = screen.getByRole("textbox", { name: "題目" });
    box.focus();
    await wait(1500);
    expect(server.saves).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "題目" })).toBe(box);
    expect(box).toHaveFocus();
  });

  it.each(["2.5", "0", "-1", ""])("refuses a score of %j", async (value) => {
    const { server } = await renderWorkspace();
    vi.useFakeTimers();
    typeScore(value);
    expect(screen.getByRole("alert")).toHaveTextContent("配分要是正整數");
    await wait(3000);
    expect(server.saves).toEqual([]);
    typeScore("3");
    await wait(1000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { score: 3 } }]);
  });

  it("does not save an option without text", async () => {
    const { server } = await renderWorkspace();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "新增選項" }));
    expect(within(field("選項與答案")).getByRole("alert")).toHaveTextContent("選項不能空白");
    await wait(2000);
    expect(server.saves).toEqual([]);
    typeInto("選項 D", "Delta");
    await wait(1000);
    expect(server.saves).toEqual([
      {
        questionId: "q1",
        fields: { question_type: "single_choice", options: ["Alpha", "Beta", "Gamma", "Delta"], correct_answer: 1 },
      },
    ]);
  });

  it("saves the answer the page shows with the options it points to", async () => {
    const { server } = await renderWorkspace({
      questions: [examQuestion("q1", { options: ["A1", "B1", "C1", "D1"], correct_answer: 0 })],
    });
    server.state.questions = [{ ...server.state.questions[0], correct_answer: 2 }];
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "刪除選項 B" }));
    await wait(1000);
    expect(server.state.questions[0]).toMatchObject({ options: ["A1", "C1", "D1"], correct_answer: 0 });
    expect(screen.getByRole("radio", { name: "A 是正確答案" })).toBeChecked();
  });

  it("clears a stored answer that no option matches when the options are saved", async () => {
    const { server } = await renderWorkspace({ questions: [examQuestion("q1", { correct_answer: "B" })] });
    vi.useFakeTimers();
    typeInto("選項 A", "First");
    await wait(1000);
    expect(server.saves).toEqual([
      {
        questionId: "q1",
        fields: { question_type: "single_choice", options: ["First", "Beta", "Gamma"], correct_answer: null },
      },
    ]);
  });

  it("keeps a literal backslash-n", async () => {
    const { server } = await renderWorkspace();
    vi.useFakeTimers();
    typeInto("題目", 'printf("Hi\\n")');
    typeInto("詳解", 'It prints "Hi\\n"');
    await wait(1000);
    expect(server.saves[0].fields).toEqual({ prompt: 'printf("Hi\\n")', explanation: 'It prints "Hi\\n"' });
  });

  it("leaves the plain texts of a document question alone", async () => {
    const { server } = await renderWorkspace({
      questions: [
        examQuestion("q1", {
          question_type: "essay",
          options: [],
          answer_format: "open_document",
          correct_answer: "Plain answer",
        }),
      ],
    });
    vi.useFakeTimers();
    typeInto("題目", "New prompt");
    await wait(1000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "New prompt" } }]);
  });

  it("does not write back what somebody else changed meanwhile", async () => {
    const { server } = await renderWorkspace();
    server.state.questions = [{ ...server.state.questions[0], score: 6 }];
    await act(() => workspace.paper.reload());
    vi.useFakeTimers();
    typeInto("題目", "New prompt");
    await wait(1000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "New prompt" } }]);
  });

  it("says why it failed and keeps the text", async () => {
    const { server } = await renderWorkspace();
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    vi.useFakeTimers();
    typeInto("題目", "Kept");
    await wait(1000);
    expect(screen.getByText("題目已鎖定")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Kept");
    expect(screen.getByText("儲存失敗")).toBeInTheDocument();
  });
});

describe("leaving a question", () => {
  it("saves what was just typed before the next question appears", async () => {
    const { server } = await renderWorkspace({ questions: two });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "Just typed");
    fireEvent.click(questionButton("2"));
    await waitFor(() => expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Just typed" } }]));
    expect(shownQuestion()).toBe(questionButton("1"));
    release();
    await screen.findByText("Second prompt");
    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Just typed")).toBeInTheDocument();
    expect(server.saves).toHaveLength(1);
  });

  it("waits for a save that is already on its way", async () => {
    const { server } = await renderWorkspace({ questions: two });
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    vi.useFakeTimers();
    typeInto("題目", "First");
    await wait(1000);
    typeInto("題目", "Second");
    fireEvent.click(questionButton("2"));
    await wait(100);
    expect(shownQuestion()).toBe(questionButton("1"));
    release();
    await wait(100);
    expect(shownQuestion()).toBe(questionButton("2"));
    expect(server.saves.map(({ fields }) => fields)).toEqual([{ prompt: "First" }, { prompt: "Second" }]);
  });

  it("stays when saving fails, until the teacher drops the change", async () => {
    const { server } = await renderWorkspace({ questions: two });
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    typeInto("題目", "Not saved");
    fireEvent.click(questionButton("2"));
    let dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("題目已鎖定");
    fireEvent.click(within(dialog).getByRole("button", { name: "繼續編輯" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(shownQuestion()).toBe(questionButton("1"));
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Not saved");

    fireEvent.click(questionButton("2"));
    dialog = await screen.findByRole("alertdialog");
    server.control.refuse = null;
    const attempts = server.saves.length;
    fireEvent.click(within(dialog).getByRole("button", { name: "捨棄變更" }));
    await screen.findByText("Second prompt");
    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Prompt q1")).toBeInTheDocument();
    expect(server.saves).toHaveLength(attempts);
  });

  it.each<[string, () => HTMLElement, () => void]>([
    ["the exam closes", () => screen.getByRole("button", { name: "關閉" }), () => expect(address).toBe("/agent")],
    [
      "the page is left",
      () => screen.getByRole("link", { name: "期中考" }),
      () => expect(screen.getByText("Another page")).toBeInTheDocument(),
    ],
  ])("saves before %s", async (_case, control, arrived) => {
    const { server } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "One");
    fireEvent.click(control());
    await waitFor(() => expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "One" } }]));
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("One");
    release();
    await waitFor(arrived);
    expect(server.saves).toHaveLength(1);
  });

  /** Saves "Saved" as the prompt, and loses the connection before the paper is read again. */
  async function saveAndGoOffline(server: ReturnType<typeof createExamServer>, leave: () => void) {
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "Saved");
    leave();
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 2000 });
    server.control.offline = true;
    server.control.hold = null;
    await act(async () => release());
    expect(server.state.questions[0].prompt).toBe("Saved");
  }

  it("moves on once the question is saved, also when the paper cannot be read again", async () => {
    const { server } = await renderWorkspace({ questions: two });
    await saveAndGoOffline(server, () => fireEvent.click(questionButton("2")));
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await expect(workspace.prepareSend()).resolves.toHaveProperty("pageContext");

    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    server.control.offline = false;
    fireEvent.click(questionButton("2"));
    await screen.findByText("Second prompt");
    expect(server.saves).toHaveLength(1);
  });

  it("never drops a change that is already saved", async () => {
    const { server } = await renderWorkspace({ questions: two });
    await saveAndGoOffline(server, () => {});
    typeInto("題目", "Not saved");
    fireEvent.click(questionButton("2"));
    const dialog = await screen.findByRole("alertdialog");
    server.control.offline = false;
    fireEvent.click(within(dialog).getByRole("button", { name: "捨棄變更" }));
    await screen.findByText("Second prompt");
    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(server.state.questions[0].prompt).toBe("Saved");
    expect(server.saves).toHaveLength(1);
  });

  it("keeps an edit that could not be saved when the whole page is replaced", async () => {
    const { server, replacePage } = await renderWorkspace();
    typeScore("2.5");
    typeInto("題目", "Typed");
    replacePage();
    await waitFor(() => expect(score()).toHaveValue(2.5));
    expect(screen.getByText("Typed")).toBeInTheDocument();
    expect(server.saves).toEqual([]);
  });

  it("shows what was saved when the whole page is replaced during a save", async () => {
    const { server, replacePage } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "Typed");
    replacePage();
    await act(async () => {});
    expect(screen.queryByText("Prompt q1")).not.toBeInTheDocument();
    release();
    expect(await screen.findByText("Typed")).toBeInTheDocument();
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Typed" } }]);
  });
});

describe("a question changed elsewhere", () => {
  it("shows the change, and saves the old value when the teacher goes back to it", async () => {
    const { server } = await renderWorkspace();
    server.state.questions = [{ ...server.state.questions[0], score: 6 }];
    await act(() => workspace.paper.reload().then(() => undefined));
    expect(score()).toHaveValue(6);
    vi.useFakeTimers();
    typeScore("10");
    await wait(1000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { score: 10 } }]);
  });

  it("says so when the teacher is editing the same thing", async () => {
    const { server } = await renderWorkspace(answered);
    typeInto("題目", "Mine");
    server.state.questions = [{ ...server.state.questions[0], prompt: "Theirs" }, server.state.questions[1]];
    await act(() => workspace.paper.reload().then(() => undefined));
    expect(await screen.findByText("這題在別處也改過")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Mine");
  });

  it("follows a corrected answer that arrives with the teacher's own save", async () => {
    const { server } = await renderWorkspace(answered);
    server.state.questions = [{ ...server.state.questions[0], correct_answer: 2 }, server.state.questions[1]];
    typeInto("選項 A", "Reworded");
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "儲存變更" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "C 是正確答案" })).toBeChecked());
    expect(savePanel()).not.toBeInTheDocument();
    await expect(workspace.prepareSend()).resolves.toHaveProperty("pageContext");
    expect(server.saves).toEqual([{ questionId: "q1", fields: { options: ["Reworded", "Beta", "Gamma"] } }]);
    expect(server.state.questions[0].correct_answer).toBe(2);
  });

  /** Holds the save of a new prompt back while `meanwhile` runs. */
  async function duringSave(meanwhile: (server: ReturnType<typeof createExamServer>) => void) {
    const { server } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    vi.useFakeTimers();
    typeInto("題目", "One");
    await wait(1000);
    expect(server.saves).toHaveLength(1);
    meanwhile(server);
    release();
    await wait(100);
    return server;
  }

  it("says so when the save brings another change of what is being typed", async () => {
    await duringSave((server) => {
      server.state.questions = [{ ...server.state.questions[0], explanation: "Theirs" }];
      typeInto("詳解", "Mine");
    });
    expect(screen.getByText("這題在別處也改過")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "詳解" })).toHaveValue("Mine");
  });

  it("asks when the save that a departure waits for brings such a change", async () => {
    const server = await duringSave((server) => {
      server.state.questions = [{ ...server.state.questions[0], explanation: "Theirs" }];
      typeInto("詳解", "Mine");
      fireEvent.click(screen.getByRole("button", { name: "關閉" }));
    });
    expect(screen.getByRole("alertdialog")).toHaveTextContent("這題在別處也改過");
    expect(server.saves).toHaveLength(1);
    expect(server.state.questions[0].explanation).toBe("Theirs");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "繼續編輯" }));
    await wait(100);
    fireEvent.click(screen.getAllByRole("button", { name: "關閉" })[0]);
    await wait(100);
    expect(address).toBe("/agent");
    expect(server.state.questions[0].explanation).toBe("Mine");
  });

  it.each<[string, (view: { replacePage: () => void }) => void]>([
    ["Back closes the exam", () => act(() => goBack())],
    ["the page is replaced", ({ replacePage }) => replacePage()],
  ])("saves text that was changed back during the save when %s", async (_case, depart) => {
    const view = await renderWorkspace();
    let release = () => {};
    view.server.control.hold = new Promise((resolve) => (release = resolve));
    vi.useFakeTimers();
    typeInto("題目", "One");
    await wait(1000);
    typeInto("題目", "Prompt q1");
    depart(view);
    release();
    await wait(100);
    expect(view.server.saves.map(({ fields }) => fields)).toEqual([{ prompt: "One" }, { prompt: "Prompt q1" }]);
    expect(view.server.state.questions[0].prompt).toBe("Prompt q1");
  });

  it("says so when text that was changed back during the save cannot be saved after Back", async () => {
    const { server } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    let saves = 0;
    vi.stubGlobal("fetch", async (...[target, init]: Parameters<typeof server.fetch>) => {
      if (init?.method === "PATCH" && ++saves > 1) throw new TypeError("Failed to fetch");
      return server.fetch(target, init);
    });
    vi.useFakeTimers();
    typeInto("題目", "One");
    await wait(1000);
    typeInto("題目", "Prompt q1");
    act(() => goBack());
    release();
    await wait(100);
    expect(screen.getByText("變更沒有儲存")).toBeInTheDocument();
  });

  it("saves text that was changed back during the save, without a warning", async () => {
    const server = await duringSave(() => typeInto("題目", "Prompt q1"));
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Prompt q1");
    await wait(1000);
    expect(server.saves.map(({ fields }) => fields)).toEqual([{ prompt: "One" }, { prompt: "Prompt q1" }]);
    expect(screen.queryByText("這題在別處也改過")).not.toBeInTheDocument();
  });

  /** An unsaved prompt in an answered exam, while the score becomes 6 elsewhere. */
  async function changeScoreElsewhere() {
    const { server } = await renderWorkspace(answered);
    typeInto("題目", "Mine");
    server.state.questions = [{ ...server.state.questions[0], score: 6 }, server.state.questions[1]];
    await act(() => workspace.paper.reload().then(() => undefined));
    expect(score()).toHaveValue(6);
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Mine");
    expect(within(savePanel()!).queryByRole("button", { name: "重新批改" })).not.toBeInTheDocument();
    return server;
  }

  it("goes on with the unsaved text on top of another change", async () => {
    const server = await changeScoreElsewhere();
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "儲存變更" }));
    await waitFor(() => expect(savePanel()).not.toBeInTheDocument());
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Mine" } }]);
    expect(server.state.questions[0].score).toBe(6);
  });

  it("leaves nothing unsaved when the text on top of another change is dropped", async () => {
    const server = await changeScoreElsewhere();
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "取消" }));
    expect(score()).toHaveValue(6);
    await expect(workspace.prepareSend()).resolves.toHaveProperty("pageContext");
    expect(server.saves).toEqual([]);
  });
});

describe("a text that met another change", () => {
  const prompts = ({ saves }: ReturnType<typeof createExamServer>) => saves.map(({ fields }) => fields.prompt);

  async function holdText() {
    const view = await renderWorkspace({ questions: two });
    typeInto("題目", "Mine");
    view.server.state.questions = [examQuestion("q1", { prompt: "Theirs" }), two[1]];
    await act(() => workspace.refresh());
    expect(screen.getByText("這題在別處也改過")).toBeInTheDocument();
    return view;
  }

  it("comes back unsaved when the whole page is replaced, however often", async () => {
    const { server, replacePage } = await holdText();
    for (let times = 0; times < 2; times += 1) {
      replacePage();
      expect(await screen.findByText("Mine")).toBeInTheDocument();
    }
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)));
    expect(server.saves).toEqual([]);
    typeInto("題目", "Mine again");
    await waitFor(() => expect(prompts(server)).toEqual(["Mine again"]), { timeout: 3000 });
  });

  it("is saved when the teacher goes back", async () => {
    const { server } = await holdText();
    act(() => goBack());
    await waitFor(() => expect(prompts(server)).toEqual(["Mine"]));
  });

  it("is saved when the teacher leaves the page", async () => {
    const { server, leavePage } = await holdText();
    leavePage();
    await waitFor(() => expect(prompts(server)).toEqual(["Mine"]));
  });
});

describe("text whose exam is not on screen", () => {
  const closing = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  /** Messages have such a button too, after the page. */
  const close = () => fireEvent.click(screen.getAllByRole("button", { name: "關閉" })[0]);
  const leavePage = () => act(() => workspace.leave(() => goTo("/classrooms")));
  const isClosed = () => expect(address).toBe("/agent");
  const isLeft = () => expect(screen.getByText("Another page")).toBeInTheDocument();
  const answerDialog = async (name: string) =>
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));

  /** The save fails, the page is replaced, and the exam cannot be read. */
  async function loseExam(options: ExamServerOptions = answered) {
    const view = await renderWorkspace(options);
    typeInto("題目", "Typed");
    view.server.control.offline = true;
    view.replacePage();
    await screen.findByText("無法開啟這場考試");
    return view;
  }

  /** The page is replaced and the save fails; the exam does not arrive before `answer` is called. */
  async function failToSave() {
    const { server, replacePage } = await renderWorkspace();
    server.control.refuse = { status: 400, message: "題目已鎖定" };
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let reads = 0;
    vi.stubGlobal("fetch", async (...[target, init]: Parameters<typeof server.fetch>) => {
      if (init?.method !== "PATCH") {
        reads += 1;
        // The contest and the paper are read once more by the save itself.
        if (reads <= 2) throw new TypeError("Failed to fetch");
        await held;
      }
      return server.fetch(target, init);
    });
    typeInto("題目", "Typed");
    replacePage();
    expect(await screen.findByText("題目已鎖定")).toBeInTheDocument();
    server.control.refuse = null;
    return { server, answer };
  }

  it.each<[string, () => void, () => void]>([
    ["closes the exam", close, isClosed],
    ["leaves the page", leavePage, isLeft],
  ])("is saved after a failed save when the teacher %s before the exam has loaded", async (_case, depart, arrived) => {
    const { server, answer } = await failToSave();
    depart();
    await act(async () => {});
    expect(address).toBe("/agent?exam=c1&question=q1");
    await act(async () => answer());
    await waitFor(arrived);
    expect(server.state.questions[0].prompt).toBe("Typed");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("is asked about once the exam has taken too long to load", async () => {
    const { replacePage } = await renderWorkspace(answered);
    typeInto("題目", "Typed");
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    vi.useFakeTimers();
    replacePage();
    close();
    await wait(9900);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(address).toBe("/agent?exam=c1&question=q1");
    await wait(200);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "捨棄變更" }));
    await wait(100);
    isClosed();
  });

  it("holds the browser back until it is dropped", async () => {
    await loseExam();
    expect(closing()).toBe(true);
    close();
    await answerDialog("捨棄變更");
    await waitFor(isClosed);
    expect(closing()).toBe(false);
  });

  it("is asked about after Back, and comes back when the teacher stays", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Typed");
    act(() => goBack());
    await waitFor(isClosed);
    expect(closing()).toBe(true);
    leavePage();
    await answerDialog("繼續編輯");
    expect(await screen.findByText("Typed")).toBeInTheDocument();
    expect(savePanel()).toBeInTheDocument();
  });

  it("does not get in the way within the exam, and is found again when the exam closes", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Typed");
    act(() => goBack());
    await waitFor(isClosed);
    act(() => workspace.open("c1", "q2"));
    await screen.findByText("Second prompt");
    close();
    await answerDialog("繼續編輯");
    expect(await screen.findByText("Typed")).toBeInTheDocument();
    expect(shownQuestion()).toBe(questionButton("1"));
  });

  it.each<[string, () => void]>([
    ["shows another question", () => workspace.show("c1", "q2")],
    ["goes to a change", () => workspace.showQuietly((select) => select("q2"))],
  ])("does not keep the page in place when the agent %s of the same exam", async (_case, move) => {
    const { server } = await renderWorkspace({ ...answered, questions: [...two, examQuestion("q3")] });
    typeInto("題目", "Typed");
    act(() => goBack());
    await waitFor(isClosed);
    act(() => workspace.open("c1", "q3"));
    await screen.findByText("Prompt q3");
    act(move);
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    await expect(workspace.saveEdits(["q1"], false)).rejects.toThrow("這題有未儲存的變更");
    expect(server.saves).toEqual([]);
    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Typed")).toBeInTheDocument();
  });

  it("is not saved over a change that arrives with the exam while the teacher closes it", async () => {
    const { server, answer } = await failToSave();
    server.state.questions = [{ ...server.state.questions[0], prompt: "Theirs" }];
    close();
    await act(async () => answer());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("這題在別處也改過");
    expect(server.state.questions[0].prompt).toBe("Theirs");
    await answerDialog("繼續編輯");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByText("Typed")).toBeInTheDocument();
    // The teacher has seen it by now.
    close();
    await waitFor(isClosed);
    expect(server.state.questions[0].prompt).toBe("Typed");
  });

  it("is not saved over a change that arrives with the exam while a message goes out", async () => {
    const { server, answer } = await failToSave();
    server.state.questions = [{ ...server.state.questions[0], prompt: "Theirs" }];
    const sending = expect(workspace.prepareSend()).rejects.toThrow("這題在別處也改過");
    await act(async () => answer());
    await sending;
    expect(screen.getByText("Typed")).toBeInTheDocument();
    expect(server.state.questions[0].prompt).toBe("Theirs");
    // The teacher has seen it by now.
    await expect(workspace.prepareSend()).resolves.toHaveProperty("pageContext");
    expect(server.state.questions[0].prompt).toBe("Typed");
  });

  it.each<[string, () => Promise<void>]>([
    ["a message goes out", () => expect(workspace.prepareSend()).rejects.toThrow("這題在別處也改過")],
    [
      "the teacher closes the exam",
      async () => {
        act(() => workspace.close());
        expect(await screen.findByRole("alertdialog")).toHaveTextContent("這題在別處也改過");
      },
    ],
  ])("is not saved over a change that the last save of a replaced page brings while %s", async (_case, depart) => {
    const { server, replacePage } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "One");
    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 2000 });
    typeInto("詳解", "Mine");
    server.state.questions = [{ ...server.state.questions[0], explanation: "Theirs" }];
    replacePage();
    const departing = depart();
    await act(async () => release());
    await departing;
    expect(screen.getByText("Mine")).toBeInTheDocument();
    expect(server.state.questions[0]).toMatchObject({ prompt: "One", explanation: "Theirs" });
  });

  /** Somebody else has written to the question, and the exam has not been read again yet. */
  async function missChange() {
    const { server } = await renderWorkspace();
    typeInto("題目", "Mine");
    server.state.questions = [{ ...server.state.questions[0], prompt: "Theirs" }];
    let reads = 0;
    vi.stubGlobal("fetch", (...request: Parameters<typeof server.fetch>) => {
      reads += 1;
      // The contest and the paper.
      return reads <= 2 ? new Promise(() => {}) : server.fetch(...request);
    });
    act(() => void workspace.refresh());
    return server;
  }

  it("is not left without a word when its last save meets another change", async () => {
    const server = await missChange();
    act(() => goTo("/classrooms"));
    isLeft();
    expect(await screen.findByText("變更沒有儲存")).toBeInTheDocument();
    expect(server.state.questions[0].prompt).toBe("Theirs");
  });

  it("is only said to have met another change when it can still come back", async () => {
    await missChange();
    act(() => goBack());
    await screen.findByText("這題在別處也改過");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText("變更沒有儲存")).not.toBeInTheDocument();
    act(() => workspace.open("c1", "q1"));
    expect(await screen.findByText("Mine")).toBeInTheDocument();
  });

  /** Closes what the failed save said. */
  async function closeMessages() {
    const buttons = within(screen.getByText("變更沒有儲存").closest("li, [role]")!.parentElement!);
    buttons.getAllByRole("button", { name: "關閉" }).forEach((button) => fireEvent.click(button));
    await waitFor(() => expect(screen.queryByText("變更沒有儲存")).not.toBeInTheDocument());
  }

  it.each<[string, () => void, () => void]>([
    ["closes the exam", () => goBack(), isClosed],
    ["leaves the page", () => goTo("/classrooms"), isLeft],
  ])("is not left without a word when Back %s", async (_case, depart, arrived) => {
    await loseExam();
    await closeMessages();
    act(depart);
    await waitFor(arrived);
    expect(await screen.findByText("變更沒有儲存")).toBeInTheDocument();
  });

  it("is not left without a word when Back leaves the page after it closed the exam", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Typed");
    act(() => goBack());
    await screen.findByText("變更沒有儲存");
    await closeMessages();
    act(() => goTo("/classrooms"));
    isLeft();
    expect(await screen.findByText("變更沒有儲存")).toBeInTheDocument();
  });

  it("is told about once when Back closes an exam whose editor cannot save it", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Typed");
    act(() => goBack());
    await screen.findByText("變更沒有儲存");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getAllByText("變更沒有儲存")).toHaveLength(1);
  });

  it("is given up with a message when its question was deleted meanwhile", async () => {
    const { server } = await loseExam({ questions: two });
    server.control.offline = false;
    server.state.questions = [server.state.questions[1]];
    await act(() => workspace.paper.reload().then(() => undefined));
    expect(await screen.findByText("這題已經不在考卷上")).toBeInTheDocument();
    expect(closing()).toBe(false);
    await expect(workspace.saveEdits(["q1"], true)).resolves.toBeUndefined();
    close();
    await waitFor(isClosed);
    expect(server.saves).toEqual([]);
  });

  it("does not hold a review up when only the save finds out that its question is gone", async () => {
    const { server } = await renderWorkspace({ questions: two });
    typeInto("題目", "Typed");
    server.state.questions = [server.state.questions[1]];
    await expect(workspace.saveEdits(["q1"], true)).resolves.toBeUndefined();
    expect(await screen.findByText("這題已經不在考卷上")).toBeInTheDocument();
    expect(await screen.findByText("Second prompt")).toBeInTheDocument();
    expect(closing()).toBe(false);
  });
});

describe("replacing the forms", () => {
  it("shows the stored question and saves on top of it", async () => {
    const { server } = await renderWorkspace();
    server.state.questions = [{ ...server.state.questions[0], score: 6 }];
    await act(() => workspace.paper.reload({ replaceForms: true }).then(() => undefined));
    expect(score()).toHaveValue(6);
    vi.useFakeTimers();
    typeInto("詳解", "New");
    await wait(1000);
    expect(server.saves).toEqual([{ questionId: "q1", fields: { explanation: "New" } }]);
    expect(server.state.questions[0].score).toBe(6);
  });

  it("keeps the fields the teacher had not saved yet", async () => {
    const { server } = await renderWorkspace(answered);
    typeInto("詳解", "Unsaved");
    server.state.questions = [{ ...server.state.questions[0], score: 6 }, server.state.questions[1]];
    await act(() => workspace.paper.reload({ replaceForms: true }).then(() => undefined));
    expect(score()).toHaveValue(6);
    expect(within(field("詳解")).getByText("Unsaved")).toBeInTheDocument();
    expect(savePanel()).toBeInTheDocument();
    expect(server.saves).toEqual([]);
  });
});

describe("an exam with answers", () => {
  it("saves only when told to", async () => {
    const { server } = await renderWorkspace(answered);
    expect(savePanel()).not.toBeInTheDocument();
    vi.useFakeTimers();
    typeInto("題目", "Reworded");
    await wait(5000);
    expect(server.saves).toEqual([]);
    vi.useRealTimers();
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "儲存變更" }));
    await waitFor(() => expect(savePanel()).not.toBeInTheDocument());
    expect(server.saves).toEqual([{ questionId: "q1", fields: { prompt: "Reworded" } }]);
  });

  it("keeps the type and the existing options in place", async () => {
    await renderWorkspace(answered);
    expect(screen.getByRole("button", { name: "單選題" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^刪除選項/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "新增選項" }));
    expect(screen.getAllByRole("button", { name: /^刪除選項/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "刪除選項 D" })).toBeInTheDocument();
  });

  it("grades again after the score changed", async () => {
    const { server } = await renderWorkspace(answered);
    typeScore("6");
    expect(await screen.findByText(/已有 2 份作答/)).toBeInTheDocument();
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "重新批改" }));
    await waitFor(() => expect(savePanel()).not.toBeInTheDocument());
    expect(server.saves).toEqual([{ questionId: "q1", fields: { score: 6, existing_grades_action: "regrade" } }]);
  });

  it("saves only what was on screen when the teacher approved it", async () => {
    const { server } = await renderWorkspace(answered);
    typeScore("6");
    const regrade = within(savePanel()!).getByRole("button", { name: "重新批改" });
    await waitFor(() => expect(regrade).toBeEnabled());
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    fireEvent.click(regrade);
    typeScore("60");
    fireEvent.click(questionButton("2"));
    await waitFor(() => expect(server.saves).toHaveLength(1));
    await act(async () => release());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("這題有未儲存的變更");
    expect(server.saves).toEqual([{ questionId: "q1", fields: { score: 6, existing_grades_action: "regrade" } }]);
    expect(server.state.questions[0].score).toBe(6);
  });

  it("does not save a score that is not a whole number", async () => {
    const { server } = await renderWorkspace(answered);
    typeScore("2.5");
    const save = await screen.findByRole("button", { name: "重新批改" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await act(async () => {});
    expect(server.saves).toEqual([]);
    expect(savePanel()).toBeInTheDocument();
  });

  it("does not let unsaved changes be sent past", async () => {
    const { server } = await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    await expect(workspace.prepareSend()).rejects.toThrow("這題有未儲存的變更");
    expect(server.saves).toEqual([]);
  });

  it.each<[string, () => void, () => void]>([
    ["another question", () => fireEvent.click(questionButton("2")), () => expect(shownQuestion()).toBe(questionButton("2"))],
    ["closing", () => fireEvent.click(screen.getByRole("button", { name: "關閉" })), () => expect(address).toBe("/agent")],
    ["leaving", () => fireEvent.click(screen.getByRole("link", { name: "期中考" })), () => expect(address).toBe("/agent?exam=c1&question=q1")],
  ])("asks before %s drops unsaved changes", async (_case, leave, arrived) => {
    const { server } = await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    leave();
    let dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "繼續編輯" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "題目" })).toHaveValue("Unsaved");
    leave();
    dialog = await screen.findByRole("alertdialog");
    // Confirming resolves the pending departure before the new question is rendered.
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "捨棄變更" }));
    });
    await waitFor(() => expect(screen.queryByText("Unsaved")).not.toBeInTheDocument());
    await waitFor(arrived);
    expect(server.saves).toEqual([]);
  });

  it("gives unsaved changes back after Back closed the exam", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    act(() => goBack());
    await waitFor(() => expect(address).toBe("/agent"));
    act(() => workspace.open("c1", "q1"));
    expect(await screen.findByText("Unsaved")).toBeInTheDocument();
    expect(savePanel()).toBeInTheDocument();
  });

  it("warns before the browser closes with unsaved changes", async () => {
    await renderWorkspace(answered);
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(closing()).toBe(false);
    typeInto("題目", "Unsaved");
    expect(closing()).toBe(true);
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "取消" }));
    expect(closing()).toBe(false);
  });

  it("notices from a refused save that students have started", async () => {
    const { server } = await renderWorkspace({ questions: two });
    server.state.contest.has_exam_attempts = true;
    server.control.refuse = { status: 400, message: "已有考生作答" };
    typeScore("6");
    expect(await screen.findByText("已有考生作答", undefined, { timeout: 2000 })).toBeInTheDocument();
    await waitFor(() => expect(savePanel()).toBeInTheDocument());
    server.control.refuse = null;
    const regrade = within(savePanel()!).getByRole("button", { name: "重新批改" });
    await waitFor(() => expect(regrade).toBeEnabled());
    fireEvent.click(regrade);
    await waitFor(() => expect(savePanel()).not.toBeInTheDocument());
    expect(server.saves.at(-1)?.fields).toEqual({ score: 6, existing_grades_action: "regrade" });
  });

  it("stops saving by itself once students have started", async () => {
    const { server } = await renderWorkspace({ questions: two });
    server.state.contest.has_exam_attempts = true;
    await act(() => workspace.paper.reload());
    vi.useFakeTimers();
    typeScore("6");
    await wait(3000);
    expect(server.saves).toEqual([]);
    expect(savePanel()).toBeInTheDocument();
  });
});

describe("what goes with a message", () => {
  it("waits for the last save of an exam closed with Back", async () => {
    const { server } = await renderWorkspace();
    let release = () => {};
    server.control.hold = new Promise((resolve) => (release = resolve));
    typeInto("題目", "Typed");
    act(() => goBack());
    await waitFor(() => expect(address).toBe("/agent"));
    const sent = vi.fn();
    const sending = workspace.prepareSend().then(sent);
    await waitFor(() => expect(server.saves).toHaveLength(1));
    expect(sent).not.toHaveBeenCalled();
    release();
    await sending;
    expect(sent).toHaveBeenCalledWith({});
  });

  it("names the exam and the question", async () => {
    await renderWorkspace({ questions: two }, "/agent?exam=c1&question=q2");
    await expect(workspace.prepareSend()).resolves.toEqual({
      pageContext: {
        path: "/agent",
        segments: [
          { type: "contest", label: "期中考", ids: { contest_id: "c1" } },
          { type: "problem", label: "第 2 題", ids: { question_id: "q2" } },
        ],
      },
    });
  });

  it("waits for the exam that is loading and for the edits it gives back", async () => {
    const { replacePage } = await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    replacePage();
    // Not in `act`, which would hold the loaded exam back until the message is ready.
    await expect(workspace.prepareSend()).rejects.toThrow("這題有未儲存的變更");
  });

  it("names an exam that was still loading", async () => {
    const { replacePage } = await renderWorkspace();
    replacePage();
    await expect(workspace.prepareSend()).resolves.toMatchObject({
      pageContext: { segments: [{ ids: { contest_id: "c1" } }, { ids: { question_id: "q1" } }] },
    });
  });

  it("does not go without edits that wait for an exam that fails to load", async () => {
    const { server, replacePage } = await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    server.control.offline = true;
    replacePage();
    await expect(workspace.prepareSend()).rejects.toThrow("這題有未儲存的變更");
    await screen.findByText("無法開啟這場考試");
    await expect(workspace.prepareSend()).rejects.toThrow("這題有未儲存的變更");
    act(() => workspace.close());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "捨棄變更" }));
    await waitFor(() => expect(address).toBe("/agent"));
    await expect(workspace.prepareSend()).resolves.toEqual({});
  });

  it("does not go without edits that wait for an exam that never loads", async () => {
    const { replacePage } = await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    vi.useFakeTimers();
    replacePage();
    const sent = vi.fn();
    const refused = vi.fn();
    void workspace.prepareSend().then(sent, (reason: Error) => refused(reason.message));
    await wait(10_000);
    expect(sent).not.toHaveBeenCalled();
    expect(refused).toHaveBeenCalledExactlyOnceWith("這題有未儲存的變更");
  });

  it("does not go past edits that wait in another question, and names that question", async () => {
    await renderWorkspace(answered);
    typeInto("題目", "Unsaved");
    act(() => goBack());
    await waitFor(() => expect(address).toBe("/agent"));
    act(() => workspace.open("c1", "q2"));
    await screen.findByText("Second prompt");
    await expect(workspace.prepareSend()).rejects.toThrow("第 1 題：這題有未儲存的變更");
    fireEvent.click(questionButton("1"));
    expect(await screen.findByText("Unsaved")).toBeInTheDocument();
    fireEvent.click(within(savePanel()!).getByRole("button", { name: "取消" }));
    await expect(workspace.prepareSend()).resolves.toHaveProperty("pageContext");
  });

  it("does not go when the page is replaced while the exam loads", async () => {
    const { replacePage } = await renderWorkspace({ questions: two });
    const load = fetch;
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    replacePage();
    const waiting = workspace.prepareSend().then(
      () => "sent",
      () => "refused",
    );
    await act(async () => {});
    vi.stubGlobal("fetch", load);
    replacePage();
    await expect(waiting).resolves.toBe("refused");
  });

  it("goes without the exam when that fails to load, never loads, or is closed", async () => {
    const { server, replacePage } = await renderWorkspace();
    server.control.offline = true;
    replacePage();
    await expect(workspace.prepareSend()).resolves.toEqual({});
    expect(await screen.findByText("無法開啟這場考試")).toBeInTheDocument();

    vi.stubGlobal("fetch", () => new Promise(() => {}));
    vi.useFakeTimers();
    act(() => void workspace.open("c2"));
    await wait(100);
    expect(address).toBe("/agent?exam=c2");
    const sent = vi.fn();
    void workspace.prepareSend().then(sent);
    await wait(5000);
    expect(sent).not.toHaveBeenCalled();
    await wait(5000);
    expect(sent).toHaveBeenCalledExactlyOnceWith({});

    void workspace.prepareSend().then(sent);
    act(() => workspace.close());
    await wait(100);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("is nothing for an exam that cannot be opened", async () => {
    await renderWorkspace({}, "/agent?exam=missing");
    await screen.findByText("無法開啟這場考試");
    await expect(workspace.prepareSend()).resolves.toEqual({});
  });
});
