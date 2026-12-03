import { afterEach, describe, expect, it } from "vitest";

import type { User } from "@/core/entities/auth.entity";
import { getAuthedLandingPath } from "./landingPath";

const onboardedUser = {
  id: 1,
  username: "student",
  role: "student",
  onboarding_completed_at: "2026-01-01T00:00:00Z",
} as unknown as User;

describe("getAuthedLandingPath", () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it("lands an onboarded user on the classrooms landing", () => {
    expect(getAuthedLandingPath(onboardedUser)).toBe("/classrooms");
  });

  it("still sends a user who has not finished onboarding to onboarding", () => {
    const user = { ...onboardedUser, onboarding_completed_at: null } as unknown as User;
    expect(getAuthedLandingPath(user)).toBe("/onboarding");
  });

  it("still honours a pending invite link before the fallback", () => {
    window.sessionStorage.setItem("qjudge.action_link_token", "abc");
    expect(getAuthedLandingPath(onboardedUser)).toBe("/invite/abc");
  });
});
