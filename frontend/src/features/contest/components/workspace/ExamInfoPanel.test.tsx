import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import { ExamInfoPanel } from "./ExamInfoPanel";

it("preserves the exam rules list and code blocks in the info panel", async () => {
  const contest = { rules: "- First rule\n- Second rule\n\n```cpp\nint main() {}\n```" } as ContestDetail;
  render(<ExamInfoPanel contest={contest} />);
  expect(await screen.findByRole("list")).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("code")).toHaveTextContent("int main() {}");
});
