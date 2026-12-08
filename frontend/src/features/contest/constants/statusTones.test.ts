import { expect, it } from "vitest";
import { APPEAL_STATUS, EXAM_STATUS, appealState } from "./statusTones";

it("reads an appeal waiting on the teacher as the one that asks for action", () => {
  expect(appealState({ status: "open", waiting_for: "staff" })).toBe("awaitingStaff");
  expect(APPEAL_STATUS[appealState({ status: "open", waiting_for: "staff" })].tone).toBe("warning");
  expect(appealState({ status: "open", waiting_for: "student" })).toBe("awaitingStudent");
  expect(appealState({ status: "closed", waiting_for: null })).toBe("closed");
});

it("marks a locked attempt as blocked with its own icon", () => {
  expect(EXAM_STATUS.locked.tone).toBe("danger");
  expect(EXAM_STATUS.locked.icon).toBeDefined();
});
