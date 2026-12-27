import { fireEvent, render, screen } from "@testing-library/react";
import { composeStories } from "@storybook/react-vite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as stories from "./AgentConversation.stories";

vi.mock("react-i18next", async (importOriginal) => importOriginal());

const { Empty, LongConversation, Running, Waiting, Question, Failed } = composeStories(stories);
const fetchSpy = vi.fn();

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it.each([
  ["empty", Empty, "嗨，我是小米"],
  ["long conversation", LongConversation, "不要加深，改成要寫出過程"],
  ["running", Running, "檢查題目敘述與答案"],
  ["waiting message", Waiting, "等待中"],
  ["question", Question, "有兩份期中考，要檢查哪一份？"],
  ["failed", Failed, "小米沒有完成"],
])("renders the %s story without a server", async (_name, Story, text) => {
  render(<Story />);
  if (_name === "running") fireEvent.click(await screen.findByRole("button", { name: "進度" }));
  expect(await screen.findByText(text)).toBeInTheDocument();
});
