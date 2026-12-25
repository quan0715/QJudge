import { expect, it } from "vitest";
import { effectiveCoverUrl } from "./coverUrl";

it("drops empty covers and keeps custom URLs", () => {
  expect(effectiveCoverUrl("")).toBeUndefined();
  expect(effectiveCoverUrl(null)).toBeUndefined();
  expect(effectiveCoverUrl(undefined)).toBeUndefined();
  expect(effectiveCoverUrl("https://cdn.example/x.png")).toBe("https://cdn.example/x.png");
});
