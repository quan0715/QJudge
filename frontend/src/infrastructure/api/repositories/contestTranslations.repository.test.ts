import { describe, expect, it, vi } from "vitest";

import { httpClient } from "@/infrastructure/api/http.client";
import { getContestTranslations } from "./contestTranslations.repository";

vi.mock("@/infrastructure/api/http.client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/infrastructure/api/http.client")>()),
  httpClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const respond = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

describe("getContestTranslations", () => {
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
