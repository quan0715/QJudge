import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { ExamCardHeader } from "./ExamCardHeader";
it("shows the preview marker in preview", () => {
  render(<ExamCardHeader title="Lab" preview />);
  expect(screen.getByRole("heading", { name:"Lab" })).toBeVisible();
  expect(screen.getByText("預覽")).toBeVisible();
});
