import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { CodingProblemDetail } from "@/core/entities/problem.entity";
import { ExamRailTarget } from "../workspace/examRailTarget";
import { CodingAnswerCard } from "./CodingAnswerCard";
import { ExamSettingsProvider } from "../workspace/ExamSettings";
import { ExamSettingsPanel } from "../workspace/ExamSettingsPanel";
const state = vi.hoisted(() => ({ user:"alice", execute:vi.fn(), hasPendingSubmission:false, result:null as unknown }));
vi.mock("@/features/auth/contexts/AuthContext", () => ({ useAuth: () => ({user:{id:state.user}}) }));
vi.mock("@/features/auth/hooks/useUserPreferences", () => ({ useUserPreferences: () => ({editorFontSize:14, editorTabSize:4, updateEditorSettings:vi.fn()}) }));
vi.mock("@/features/problems/hooks/useSubmission", () => ({useSubmission: () => ({
  executionState: {type:"submit",status:state.result ? "complete":"idle",result:state.result}, execute:state.execute,
  hasPendingSubmission:state.hasPendingSubmission, showing:0,
})}));
vi.mock("@/features/problems/contexts/useJudgeQueue", () => ({useWatchProblem:vi.fn()}));
vi.mock("@/shared/contexts/ToastContext", () => ({useToast:() => ({showToast:vi.fn()})}));
vi.mock("@/shared/ui/editor/QJudgeEditor", () => ({QJudgeEditor: ({value,onChange}:{value:string;onChange:(value:string)=>void}) =>
  <textarea aria-label="Code" value={value} onChange={e => onChange(e.target.value)} />}));
const problem: CodingProblemDetail = {id:"p1",title:"Lab",description:"Sort numbers",difficulty:"easy",tags:[],isSolved:false,
  languageConfigs:["cpp","python"].map(language => ({language,templateCode:"template",isEnabled:true})),testCases:[]};
const props = {problem, problemLabel:"A",contestId:"c",renderSubmissions:() => <div>Records</div>};
beforeEach(() => {
  const storage = new Map<string,string>();
  vi.mocked(localStorage.getItem).mockImplementation(key => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key,v) => {storage.set(key,v);});
  state.user="alice"; state.result=null; state.hasPendingSubmission=false; state.execute.mockReset();
});
it("renders the statement and the editor", () => {
  render(<CodingAnswerCard {...props} />); expect(screen.getByText("Sort numbers")).toBeVisible();
  expect(screen.getByRole("textbox",{name:"Code"})).toBeVisible();
});
it("labels each sample column and keeps hidden cases out of the statement", () => {
  const testCases = [
    { input: "5 3", output: "8", isSample: true },
    { input: "secret", output: "hidden", isSample: true, isHidden: true },
  ];
  render(<CodingAnswerCard {...props} problem={{ ...problem, testCases }} />);
  const statement = within(screen.getByRole("article"));
  expect(statement.getByText("輸入").nextElementSibling).toHaveTextContent("5 3");
  expect(statement.getByText("輸出").nextElementSibling).toHaveTextContent("8");
  expect(statement.queryByText("secret")).toBeNull();
});
it("leaves the language and editor settings to the exam settings panel", () => {
  render(<CodingAnswerCard {...props} />);
  expect(screen.queryByRole("combobox",{name:"程式語言"})).toBeNull();
  expect(screen.queryByRole("button",{name:"編輯器設定"})).toBeNull();
});
it("changes language from the exam settings panel", () => {
  render(<ExamSettingsProvider><CodingAnswerCard {...props} /><ExamSettingsPanel /></ExamSettingsProvider>);
  const select=screen.getByRole("combobox",{name:"程式語言"}); expect(select).toHaveValue("cpp");
  fireEvent.change(select,{target:{value:"python"}}); expect(select).toHaveValue("python");
});
it("puts an icon on test and submit", () => {
  render(<CodingAnswerCard {...props} />);
  for (const name of ["測試","繳交"]) expect(screen.getByRole("button",{name}).querySelector("svg")).not.toBeNull();
});
it("keeps a draft per problem when switching", () => {
  const view=render(<CodingAnswerCard {...props} />); fireEvent.change(screen.getByLabelText("Code"),{target:{value:"draft"}});
  view.rerender(<CodingAnswerCard {...props} problem={{...problem,id:"p2"}} />); expect(screen.getByLabelText("Code")).toHaveValue("template");
  view.rerender(<CodingAnswerCard {...props} />); expect(screen.getByLabelText("Code")).toHaveValue("draft");
});
it("does not show the previous account's draft", () => {
  const view=render(<CodingAnswerCard {...props} />); fireEvent.change(screen.getByLabelText("Code"),{target:{value:"secret"}});
  state.user="bob"; view.rerender(<CodingAnswerCard {...props} />); expect(screen.getByLabelText("Code")).toHaveValue("template");
});
it("disables copying when proctored", () => {
  render(<CodingAnswerCard {...props} disableCopy />); expect(fireEvent.copy(screen.getByText("Sort numbers"))).toBe(false);
});
it("opens the first failure with its diff and keeps hidden data out of the details", () => {
  state.result = {
    type: "submit", status: "WA", passed: 1, total: 3,
    cases: [
      { id: "a", passed: true, status: "AC" },
      { id: "b", passed: false, status: "WA", input: "5 3", expectedOutput: "2", actualOutput: "8" },
      { id: "c", passed: false, status: "WA", isHidden: true, input: "secret", actualOutput: "secret", expectedOutput: "secret" },
    ],
  };
  render(<CodingAnswerCard {...props} />);
  fireEvent.click(screen.getByRole("tab", { name: "結果" }));
  expect(screen.getByRole("button", { name: /#2 WA/ })).toHaveAttribute("aria-pressed", "true");
  const diff = within(screen.getByRole("group", { name: "輸出比較" }));
  expect(diff.getByText("2")).toBeVisible();
  expect(diff.getByText("8")).toBeVisible();
  expect(screen.getByText("5 3")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /#3 WA/ }));
  expect(screen.queryByRole("group", { name: "輸出比較" })).toBeNull();
  expect(screen.queryByText("secret")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "查看提交紀錄" }));
  expect(screen.getByText("Records")).toBeVisible();
});
it("runs samples and shows the result tab", () => {
  render(<CodingAnswerCard {...props} />); fireEvent.click(screen.getByRole("button", {name:"測試"}));
  expect(state.execute).toHaveBeenCalledWith("test"); expect(screen.getByRole("tab", {name:"結果",selected:true})).toBeVisible();
});
it("submits and reports accepted", () => {
  const onAccepted=vi.fn(); const view=render(<CodingAnswerCard {...props} onAccepted={onAccepted} />);
  fireEvent.click(screen.getByRole("button",{name:"繳交"})); expect(state.execute).toHaveBeenCalledWith("submit");
  state.result={type:"submit",status:"AC",passed:1,total:1}; view.rerender(<CodingAnswerCard {...props} onAccepted={onAccepted} />);
  expect(onAccepted).toHaveBeenCalledWith("p1");
});
it("asks before resubmitting while judging", () => {
  state.hasPendingSubmission=true; render(<CodingAnswerCard {...props} />);
  fireEvent.click(screen.getByRole("button",{name:"繳交"})); expect(screen.getByRole("alertdialog")).toBeVisible();
  expect(state.execute).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole("button",{name:"確定繳交"}));
  expect(state.execute).toHaveBeenCalledWith("submit");
});
it("hides submit in test-only mode", () => {
  render(<CodingAnswerCard {...props} testOnly />); expect(screen.queryByRole("button",{name:"繳交"})).toBeNull();
  expect(screen.getByRole("button",{name:"測試"})).toBeEnabled();
});
it("disables test and submit when submission is closed", () => {
  render(<CodingAnswerCard {...props} submissionDisabled />);
  for(const name of ["測試","繳交"]) expect(screen.getByRole("button",{name})).toBeDisabled();
});
it("shows the submission records tab", () => {
  render(<CodingAnswerCard {...props} />); fireEvent.click(screen.getByRole("tab",{name:"提交紀錄"}));
  expect(screen.getByRole("tabpanel")).toHaveTextContent("Records");
});

it("shows the configured memory limit in megabytes", () => {
  render(<CodingAnswerCard {...props} problem={{ ...problem, memoryLimit: 128 }} />);
  expect(screen.getByText(/128 MB/)).toBeVisible();
});

it("resizes the statement and the test area with the same separator the paper answer uses",()=>{
  render(<CodingAnswerCard {...props} />);
  const wide=screen.getByRole("separator",{name:"調整題目區寬度"});
  expect(wide).toHaveAttribute("aria-orientation","vertical");
  fireEvent.keyDown(wide,{key:"ArrowRight"});
  expect(Number(wide.getAttribute("aria-valuenow"))).toBe(44);
  const tall=screen.getByRole("separator",{name:"調整測試區高度"});
  expect(tall).toHaveAttribute("aria-orientation","horizontal");
  const before=Number(tall.getAttribute("aria-valuenow"));
  fireEvent.keyDown(tall,{key:"ArrowUp"});
  expect(Number(tall.getAttribute("aria-valuenow"))).toBeLessThan(before);
  expect(screen.getByLabelText("Code")).toBeVisible();
});

it("gives the editor its own panel bar that is always there, holding test and submit and no way to close it", () => {
  render(<CodingAnswerCard {...props} />);
  const bar = screen.getByRole("heading",{name:"程式碼編輯器"}).closest("header") as HTMLElement;
  for (const name of ["測試","繳交"]) expect(within(bar).getByRole("button",{name})).toBeVisible();
  expect(within(bar).queryByRole("button",{name:/關閉|close/i})).toBeNull();
  expect(within(bar).getByText("C++")).toBeVisible();
});
it("leaves the statement's own bar to the problem, with no actions in it", () => {
  render(<CodingAnswerCard {...props} points={25} problem={{ ...problem, timeLimit: 1000, memoryLimit: 256 }} />);
  const bar = screen.getByText("1000 ms").closest("header") as HTMLElement;
  expect(within(bar).getByText("256 MB")).toBeVisible();
  expect(bar).toHaveTextContent("25");
  expect(within(bar).queryByRole("button")).toBeNull();
  expect(within(screen.getByRole("article")).getByRole("heading", { name: /Lab/ })).toBeVisible();
});

it("moves the active problem and actions to the rail and restores the toolbar on phones", () => {
  const rail = document.createElement("div");
  document.body.appendChild(rail);
  const card = (target: HTMLDivElement | null, label: string) => (
    <ExamRailTarget.Provider value={target}>
      <CodingAnswerCard {...props} problem={{ ...problem, id: label }} problemLabel={label} />
    </ExamRailTarget.Provider>
  );
  const view = render(card(rail, "A"));
  expect(within(rail).getByText("A")).toBeVisible();
  expect(screen.getAllByRole("button", { name: "繳交" })).toHaveLength(1);
  fireEvent.click(within(rail).getByRole("button", { name: "測試" }));
  expect(state.execute).toHaveBeenCalledWith("test");
  view.rerender(card(rail, "B"));
  expect(within(rail).queryByText("A")).toBeNull();
  expect(within(rail).getByText("B")).toBeVisible();
  fireEvent.click(within(rail).getByRole("button", { name: "繳交" }));
  expect(state.execute).toHaveBeenCalledWith("submit");
  view.rerender(card(null, "B"));
  expect(rail).toBeEmptyDOMElement();
  expect(screen.getByRole("button", { name: "繳交" })).toBeVisible();
  rail.remove();
});

it("keeps an explicitly cleared draft when returning from another problem", () => {
  const view = render(<CodingAnswerCard {...props} />);
  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "" } });
  view.rerender(<CodingAnswerCard {...props} problem={{ ...problem, id: "p2" }} />);
  expect(screen.getByLabelText("Code")).toHaveValue("template");
  view.rerender(<CodingAnswerCard {...props} />);
  expect(screen.getByLabelText("Code")).toHaveValue("");
});
