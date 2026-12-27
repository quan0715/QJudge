import { describe, expect, it } from "vitest";
import { mapResourceList, readResource } from "./resource.client";

describe("plain resource responses", () => {
  it("maps bare and paginated lists without losing the total", () => {
    const label = (value: number) => String(value);
    expect(mapResourceList([1, 2], label)).toEqual({ results: ["1", "2"], count: 2 });
    expect(mapResourceList({ results: [3], count: 17 }, label)).toEqual({ results: ["3"], count: 17 });
    expect(mapResourceList({ results: [4] }, label)).toEqual({ results: ["4"], count: 1 });
    expect(mapResourceList({ count: 0 }, label)).toEqual({ results: [], count: 0 });
  });

  it("does not unwrap resource fields that resemble an envelope", async () => {
    const row = { data: [1], meta: { label: "test" } };
    await expect(readResource(Response.json(row), "denied", "failed")).resolves.toEqual(row);
  });

  it("uses the endpoint's 403 message without exposing server details", async () => {
    const response = Response.json({ detail: "internal" }, { status: 403 });
    await expect(readResource(response, "denied", "failed")).rejects.toThrow("denied");
    expect(response.bodyUsed).toBe(false);
  });

  it.each([
    ['{"detail":"unavailable"}', "unavailable"],
    ['{"detail":{}}', "failed"],
    ["<html>", "failed"],
    ["", "failed"],
  ])("handles error body %s", async (body, message) => {
    const response = new Response(body, { status: 400 });
    await expect(readResource(response, "denied", "failed")).rejects.toThrow(message);
  });
});
