import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getContestTranslations, saveContestTranslation, startContestTranslations } from "@/infrastructure/api/repositories/contestTranslations.repository";
import { TranslationTools } from "./TranslationTools";

vi.mock("@/infrastructure/api/repositories/contestTranslations.repository", () => ({
  getContestTranslations: vi.fn(), saveContestTranslation: vi.fn(), startContestTranslations: vi.fn(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const first = {
  id: "a", fields: { prompt: "Current wording" }, source_language: "en",
  versions: [{ language: "zh-TW", status: "idle" as const, fields: { prompt: "原譯" },
    stale_fields: ["prompt"], suggestions: {}, revision: "r1" }],
};
const second = {
  ...first, id: "b", source_language: "ja",
  versions: [{ ...first.versions[0], stale_fields: [], revision: "r2" }],
};
const state = { can_edit: true, questions: [first, second] };

describe("teacher contest translations", () => {
  beforeEach(() => {
    vi.mocked(getContestTranslations).mockResolvedValue(state);
    vi.mocked(saveContestTranslation).mockResolvedValue(state);
    vi.mocked(startContestTranslations).mockResolvedValue(state);
  });
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it("refreshes source changes without translating and syncs only stale question/language pairs", async () => {
    const flush = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<TranslationTools contestId="contest" currentId="a" sourceRevision={1} flushSource={flush} />);
    const sync = await screen.findByRole("button", { name: "translations.sync" });
    rerender(<TranslationTools contestId="contest" currentId="a" sourceRevision={2} flushSource={flush} />);
    expect(startContestTranslations).not.toHaveBeenCalled();
    fireEvent.click(sync);
    await waitFor(() => expect(startContestTranslations).toHaveBeenCalledWith("contest", { target_languages: ["zh-TW"], question_ids: ["a"] }));
    expect(flush).toHaveBeenCalledOnce();
  });

  it("batches all selected languages into one request, honoring individual source languages", async () => {
    render(<TranslationTools contestId="contest" currentId="b" />);
    fireEvent.click(screen.getByRole("button", { name: "translations.batch" }));
    await screen.findByRole("checkbox", { name: "한국어" });
    fireEvent.click(screen.getByRole("checkbox", { name: "한국어" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "translations.start" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "translations.start" }));
    await waitFor(() => expect(startContestTranslations).toHaveBeenCalledWith("contest", { target_languages: ["zh-TW", "ko"] }));
  });

  it("keeps reviewed text until a manual save and includes the revision used for editing", async () => {
    vi.mocked(getContestTranslations).mockResolvedValue({ ...state, questions: [{
      ...first, versions: [{ ...first.versions[0], suggestions: { prompt: "建議的新譯文" } }],
    }] });
    render(<TranslationTools contestId="contest" currentId="a" />);
    fireEvent.click(await screen.findByRole("button", { name: /translations.versions/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "translations.useSuggestion" })).toBeEnabled());
    expect(screen.getByRole("textbox")).toHaveValue("原譯");
    fireEvent.click(screen.getByRole("button", { name: "translations.useSuggestion" }));
    expect(screen.getByRole("textbox")).toHaveValue("建議的新譯文");
    expect(saveContestTranslation).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "translations.version" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "translations.close" }));
    expect(screen.getByRole("alert")).toHaveTextContent("translations.unsaved");
    expect(screen.getByRole("textbox")).toHaveValue("建議的新譯文");
    fireEvent.click(screen.getByRole("button", { name: "translations.save" }));
    await waitFor(() => expect(saveContestTranslation).toHaveBeenCalledWith("contest", {
      language: "zh-TW", question_id: "a", fields: { prompt: "建議的新譯文" }, revision: "r1",
    }));
  });

  it("resumes an active job from storage and offers an explicit retry for a failed translation", async () => {
    const running = { ...first, versions: [{ ...first.versions[0], status: "running" as const }] };
    const failed = { ...first, versions: [{ ...first.versions[0], status: "failed" as const }] };
    vi.mocked(getContestTranslations)
      .mockResolvedValueOnce({ can_edit: true, questions: [running] })
      .mockResolvedValue({ can_edit: true, questions: [failed] });
    render(<TranslationTools contestId="contest" />);
    expect(await screen.findByRole("status")).toHaveTextContent("translations.progress");
    await screen.findByRole("button", { name: "translations.sync" }, { timeout: 3000 });
    expect(startContestTranslations).not.toHaveBeenCalled();
  });

  it("opens a saved translation read-only after the exam starts", async () => {
    vi.mocked(getContestTranslations).mockResolvedValue({ ...state, can_edit: false });
    render(<TranslationTools contestId="contest" />);
    fireEvent.click(await screen.findByRole("button", { name: "translations.versions" }));
    expect(await screen.findByRole("textbox")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "translations.sync" })).toBeNull();
  });
});
