import { describe, expect, it } from "vitest";

import type { Classroom } from "@/core/entities/classroom.entity";
import { pickLandingClassroom, sortClassroomsByRole } from "./classroomLanding";

const make = (id: string, name: string, role: Classroom["currentUserRole"]) =>
  ({ id, name, currentUserRole: role }) as Classroom;

const list = [
  make("1", "A", "member"),
  make("2", "Z", "owner"),
  make("3", "B", "manager"),
];

describe("sortClassroomsByRole", () => {
  it("orders platform_admin, owner, manager, member", () => {
    const sorted = sortClassroomsByRole([
      make("m", "A", null),
      make("p", "Q", "platform_admin"),
      ...list,
    ]);
    expect(sorted.map((c) => c.id)).toEqual(["p", "2", "3", "m", "1"]);
  });

  it("sorts by name within the same role and does not mutate", () => {
    const input = [make("b", "B", "owner"), make("a", "A", "owner")];
    expect(sortClassroomsByRole(input).map((c) => c.id)).toEqual(["a", "b"]);
    expect(input[0].id).toBe("b");
  });
});

describe("pickLandingClassroom", () => {
  it("returns the remembered classroom when it is in the list", () => {
    expect(pickLandingClassroom(list, "1")?.id).toBe("1");
  });

  it("falls back to the first sorted classroom when memory is not in the list", () => {
    expect(pickLandingClassroom(list, "gone")?.name).toBe("Z");
  });

  it("returns the first sorted classroom without memory", () => {
    expect(pickLandingClassroom(list, null)?.name).toBe("Z");
  });

  it("returns null for an empty list", () => {
    expect(pickLandingClassroom([], "1")).toBeNull();
  });
});
