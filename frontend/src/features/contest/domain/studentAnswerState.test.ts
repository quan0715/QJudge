import { it, expect } from "vitest";
import { hasAnswerContent, codingAnswerState } from "./studentAnswerState";

it("counts actual answer content, including option zero, formulas and code", () => {
  const doc = (children: unknown[], format = "text") => ({ version: 1, nodes: [{type:"paragraph", format, children}] });
  for (const blank of [undefined, null, "", "  ", [], {}, doc([]), doc([{type:"text",text:"   "}],"code")]) {
    expect(hasAnswerContent(blank)).toBe(false);
  }
  for (const answer of [0, [0], "x", doc([{type:"math",latex:"x"}]), doc([{type:"text",text:"if"}],"code")]) {
    expect(hasAnswerContent(answer)).toBe(true);
  }
});

it("distinguishes submissions, judging, and prior passes from never submitted", () => {
  const item = {id:"a", problemId:"p", title:"A", label:"A"};
  const navigator = {answeredIds: new Set<string>()};
  expect(codingAnswerState(item,navigator).state).toBe("notSubmitted");
  expect(codingAnswerState({...item,userStatus:"NS"},navigator).state).toBe("notSubmitted");
  expect(codingAnswerState({...item,userStatus:"WA"},navigator).state).toBe("rejected");
  expect(codingAnswerState({...item,userStatus:"judging"},navigator).state).toBe("judging");
  expect(codingAnswerState({...item,userStatus:"AC"},{...navigator,judgeStatuses:{p:"judging"}}))
    .toMatchObject({accepted:true, state:"judging"});
});
