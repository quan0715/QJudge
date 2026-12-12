import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StudentExamStatusLabel } from "./StudentExamStatusLabel";

describe("StudentExamStatusLabel", () => {
  it.each([
    ["upcoming", "未開始"],
    ["running", "進行中"],
    ["submitted", "已交卷"],
    ["unpublished", "成績未公布"],
    ["published", "成績已公布"],
    ["absent", "未參加"],
  ] as const)("names %s with the class list's word", (status, label) => {
    render(<StudentExamStatusLabel status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
