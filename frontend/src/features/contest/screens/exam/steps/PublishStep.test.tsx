import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ContestDetail } from "@/core/entities/contest.entity";
import PublishStep from "./PublishStep";

const { update, warning, refresh } = vi.hoisted(() => ({ update: vi.fn(), warning: vi.fn(), refresh: vi.fn() }));
vi.mock("@/infrastructure/api/repositories", () => ({ updateContest: update }));
vi.mock("@/features/contest/hooks/useExamPublishWarning", () => ({ useExamPublishWarning: () => warning }));
vi.mock("@/features/contest/contexts", () => ({ useContest: () => ({ refreshContest: refresh }), useContestAdmin: () => ({ participants: [] }) }));
vi.mock("../../admin/panels/AdminContestSettingsScreen", () => ({ ContestSettingsOverlay: () => null }));
const exam = { id: "e", status: "draft", contestType: "paper_exam", examQuestionsCount: 1, permissions: { canToggleStatus: true }, startTime: "2026-05-01", endTime: "2026-05-02" } as ContestDetail;
beforeEach(() => { vi.clearAllMocks(); warning.mockResolvedValue(undefined); });

it("publishes a scheduled draft after checking its paper", async () => {
  render(<PublishStep contest={exam} contestId="e" />);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.steps.publish" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "published" }));
  expect(warning).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps publication blocked while a paper warning awaits confirmation", async () => {
  warning.mockResolvedValue("Missing answer");
  render(<PublishStep contest={exam} contestId="e" />);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.steps.publish" }));
  expect(await screen.findByText("Missing answer")).toBeVisible();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "button.cancel" }));
  expect(update).not.toHaveBeenCalled();
});

it("returns a published exam to draft only after confirmation", async () => {
  render(<PublishStep contest={{ ...exam, status: "published" }} contestId="e" />);
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  expect(await screen.findByRole("dialog")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "examWorkspace.publish.retract" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("e", { status: "draft" }));
});
