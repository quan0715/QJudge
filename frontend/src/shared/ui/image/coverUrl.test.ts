import { expect, it } from "vitest";
import { effectiveCoverUrl } from "./coverUrl";
import { LEGACY_PRESET_COVER_URLS } from "./presetCoverImages";

it("drops legacy preset and empty covers, keeps real ones", () => {
  expect(effectiveCoverUrl(LEGACY_PRESET_COVER_URLS[0])).toBeUndefined();
  expect(effectiveCoverUrl("")).toBeUndefined();
  expect(effectiveCoverUrl(null)).toBeUndefined();
  expect(effectiveCoverUrl(undefined)).toBeUndefined();
  expect(effectiveCoverUrl("https://cdn.example/x.png")).toBe("https://cdn.example/x.png");
});
