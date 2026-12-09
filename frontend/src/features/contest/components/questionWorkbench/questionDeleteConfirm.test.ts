import { describe, expect, it } from "vitest";
import { buildQuestionDeleteConfirm } from "./questionDeleteConfirm";

const t = ((_key: string, fallback: string, values?: Record<string, unknown>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values?.[k] ?? ""))) as never;

describe("buildQuestionDeleteConfirm", () => {
  it("mentions submissions when there are any", () => {
    expect(buildQuestionDeleteConfirm(t, { count: 3, unit: "submissions" }).body).toBe(
      "已有 3 份提交，刪除後會一併移除。",
    );
  });

  it("mentions answers for paper questions", () => {
    expect(buildQuestionDeleteConfirm(t, { count: 2, unit: "answers" }).body).toBe(
      "已有 2 份作答，刪除後會一併移除。",
    );
  });

  it("uses the plain confirm when count is 0", () => {
    const options = buildQuestionDeleteConfirm(t, { count: 0, unit: "submissions" });
    expect(options.body).toBe("確定刪除選取的題目或題組？");
    expect(options).toMatchObject({ title: "刪除這題", danger: true, confirmLabel: "刪除" });
  });
});
