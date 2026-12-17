import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InstructionTranslations } from "./InstructionTranslations";

const api = vi.hoisted(() => ({
  getContestTranslations: vi.fn(), startContestTranslations: vi.fn(), saveContestTranslation: vi.fn(),
}));
vi.mock("@/infrastructure/api/repositories", () => api);
vi.mock("@/shared/contexts", () => {
  const showToast = vi.fn();
  return { useToast: () => ({ showToast }) };
});
vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init: () => {} } };
});

it("flushes the source, waits for confirmation, then opens the shared translation editor", async () => {
  const flush = vi.fn().mockResolvedValue(undefined);
  const item = { id: "c", fields: { rules: "不得交談" }, source_language: "zh-TW", versions: [] };
  api.getContestTranslations.mockResolvedValue({ can_edit: true, questions: [item] });
  api.startContestTranslations.mockResolvedValue({ can_edit: true, questions: [{
    ...item, versions: [{ language: "en", fields: { rules: "No talking" }, stale_fields: [], suggestions: {}, status: "idle" }],
  }] });
  render(<InstructionTranslations contestId="c" flush={flush} />);
  fireEvent.click(screen.getByText("translations.instructions"));
  expect(flush).toHaveBeenCalledOnce();
  const start = await screen.findByText("translations.startTranslation");
  await waitFor(() => expect(start.closest("button")).toBeEnabled());
  expect(api.startContestTranslations).not.toHaveBeenCalled();
  fireEvent.click(start);
  expect(await screen.findByDisplayValue("No talking")).toBeVisible();
  expect(api.startContestTranslations).toHaveBeenCalledWith("c", { target_languages: ["en"] }, "instructions");
});
