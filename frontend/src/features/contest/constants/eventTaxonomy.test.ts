import { CheckmarkFilled, Locked } from "@popcornt/ui";
import { expect, it } from "vitest";
import { getEventTypeIcon } from "./eventTaxonomy";

it("distinguishes unlocking from locking in the proctor timeline", () => {
  expect(getEventTypeIcon("lock", 1)).toBe(Locked);
  expect(getEventTypeIcon("unlock", 1)).toBe(CheckmarkFilled);
});
