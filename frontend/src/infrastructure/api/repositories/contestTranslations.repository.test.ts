import { describe, expect, it, vi } from "vitest";

import { httpClient } from "@/infrastructure/api/http.client";
import { getContestTranslations, startContestTranslations, saveContestTranslation } from "./contestTranslations.repository";

vi.mock("@/infrastructure/api/http.client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/infrastructure/api/http.client")>()),
  httpClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const respond = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

describe("getContestTranslations", () => {
  it("isolates instruction reads, jobs and corrections from the question batch", async () => {
    const path = "/api/v1/contests/c/translations/?scope=instructions";
    for (const method of [httpClient.get, httpClient.post, httpClient.patch]) {
      vi.mocked(method).mockResolvedValueOnce(respond({ questions: [] }));
    }
    await getContestTranslations("c", undefined, "instructions");
    await startContestTranslations("c", { target_languages: ["en"] }, "instructions");
    await saveContestTranslation("c", { question_id: "c", source_language: "ja" }, "instructions");
    expect(httpClient.get).toHaveBeenCalledWith(path, expect.anything());
    expect(httpClient.post).toHaveBeenCalledWith(path, expect.anything(), expect.anything());
    expect(httpClient.patch).toHaveBeenCalledWith(path, expect.anything(), expect.anything());
  });

  it("returns the questions the server sent", async () => {
    const question = { id: "q1", source_language: "zh-TW", fields: { title: "標題" }, versions: [] };
    vi.mocked(httpClient.get).mockResolvedValueOnce(respond({ can_edit: true, questions: [question] }));
    await expect(getContestTranslations("contest")).resolves.toEqual({ can_edit: true, questions: [question] });
  });

  it("reads an unexpected reply as nothing translated", async () => {
    vi.mocked(httpClient.get).mockResolvedValueOnce(respond([]));
    await expect(getContestTranslations("contest")).resolves.toEqual({ can_edit: false, questions: [] });
  });
});
