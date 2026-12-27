import { screen } from "@testing-library/react";
import { composeStories } from "@storybook/react-vite";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import * as stories from "./AgentWorkspace.stories";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

const {
  ChoiceQuestion,
  QuestionGroup,
  AnsweredExam,
  Findings,
  FindingsPhone,
  FindingsOnFields,
  ChangedQuestion,
  ChangedQuestionPhone,
  ReviewRowPhone,
  AddedOption,
  SeveralChanges,
  DecidedChange,
  NewQuestion,
  DeletedQuestion,
  ChangeWithGrades,
  ChangeWithError,
  OtherRequest,
  Unavailable,
  NoQuestions,
} = composeStories(stories);
const fetchSpy = vi.fn();

beforeAll(async () => {
  await i18n.changeLanguage("zh-TW");
});

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it.each([
  ["choice question", ChoiceQuestion, "下列程式的時間複雜度為何？"],
  ["question group", QuestionGroup, "二元搜尋樹"],
  ["answered exam", AnsweredExam, /這題已有 32 份作答/],
  ["findings", Findings, "未設定正確答案"],
  ["findings on fields", FindingsOnFields, "第 1 題有兩個地方要調整。"],
  ["changed question", ChangedQuestion, "4 項修改"],
  ["added option", AddedOption, "1 項修改"],
  ["several changes", SeveralChanges, "以右子樹的最小值取代；右子樹是空的時候，由左子樹接上。"],
  ["decided change", DecidedChange, "將套用"],
  ["new question", NewQuestion, "以雜湊表查詢一筆資料，平均時間複雜度為何？"],
  ["deleted question", DeletedQuestion, "將刪除"],
  ["change with grades", ChangeWithGrades, "已有 32 份作答"],
  ["change with an error", ChangeWithError, "配分要是正整數"],
  ["other request", OtherRequest, "import_from_bank"],
  ["unavailable", Unavailable, "無法開啟這場考試"],
  ["exam without questions", NoQuestions, "這份考卷沒有題目"],
])("renders the %s story without a server", async (_name, Story, text) => {
  await Story.run();
  expect(await screen.findAllByText(text)).not.toHaveLength(0);
  expect(screen.getByText("檢查期中考的題目")).toBeInTheDocument();
});

it.each([
  ["findings", FindingsPhone, "conversation", /選項 C 和 D 都正確/],
  ["review row", ReviewRowPhone, "conversation", /第 1 題.*4 項修改/],
  ["changed question", ChangedQuestionPhone, "workspace", "套用"],
])("shows the %s story in the %s of a phone", async (_name, Story, pane, button) => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media === "(max-width: 672px)",
    addEventListener() {},
    removeEventListener() {},
  }));
  await Story.run();
  expect(await screen.findByRole("button", { name: button })).toBeVisible();
  const conversation = screen.getByLabelText("對話");
  if (pane === "conversation") expect(conversation).toBeVisible();
  else expect(conversation).not.toBeVisible();
});
