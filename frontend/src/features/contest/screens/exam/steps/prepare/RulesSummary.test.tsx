import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RulesSummary } from "./RulesSummary";
import type { PublishDraft } from "./usePrepareSettings";

const draft: PublishDraft = {
  name: "期中考", description: "", rules: "- 禁止交談\n- 不可使用手機", startTime: "", endTime: "",
  attendanceCheckEnabled: false, attendancePhotoPolicy: "room", cheatDetectionEnabled: true, webcamRequired: true,
  allowMultipleJoins: false, scoreboardVisibleDuringContest: false, expandQuestionNumbers: false,
} as PublishDraft;

const renderSummary = (overrides: Partial<PublishDraft> = {}, isPaper = true, onOpen = vi.fn()) =>
  render(<RulesSummary draft={{ ...draft, ...overrides }} isPaper={isPaper} done onOpen={onOpen} />);

const cell = (name: string) => screen.getByRole("button", { name: new RegExp("^" + name) });

it("lays out every setting as a cell with its current value", () => {
  renderSummary();
  expect(cell("防作弊")).toHaveTextContent("開啟・需要 Webcam");
  expect(cell("簽到")).toHaveTextContent("不簽到");
  expect(within(cell("簽到")).getByText("不簽到")).toHaveAttribute("data-off", "true");
  expect(cell("斷線重入")).toHaveTextContent("不可");
  expect(cell("考中排行榜")).toHaveTextContent("不顯示");
  expect(cell("題號")).toHaveTextContent("1(a). 1(b).");
  expect(cell("考試規則")).toHaveTextContent("2 行");
  expect(cell("考試名稱")).toHaveTextContent("期中考");
});

it("names the photo policy once check-in is on, and leaves numbering out of a coding exam", () => {
  renderSummary({ attendanceCheckEnabled: true, attendancePhotoPolicy: "room_and_selfie", rules: "" }, false);
  expect(cell("簽到")).toHaveTextContent("QR・前＋後鏡頭");
  expect(within(cell("考試規則")).getByText("沒有")).toHaveAttribute("data-off", "true");
  expect(screen.queryByRole("button", { name: /^題號/ })).toBeNull();
});

it("opens the settings focused on the cell the teacher picked", () => {
  const onOpen = vi.fn();
  renderSummary({}, true, onOpen);
  fireEvent.click(cell("簽到"));
  expect(onOpen).toHaveBeenLastCalledWith("attendance");
  fireEvent.click(cell("考試規則"));
  expect(onOpen).toHaveBeenLastCalledWith("rules");
  fireEvent.click(screen.getByRole("button", { name: /考試設定/ }));
  expect(onOpen).toHaveBeenLastCalledWith();
});

it("edits nothing here", () => {
  renderSummary();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});
