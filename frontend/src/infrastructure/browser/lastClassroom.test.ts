import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  forgetLastClassroom,
  readLastClassroomId,
  rememberLastClassroom,
} from "./lastClassroom";

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void map.set(k, v)),
    removeItem: vi.fn((k: string) => void map.delete(k)),
  };
};

describe("lastClassroom", () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads back what was remembered", () => {
    rememberLastClassroom(1, "c-1");
    expect(readLastClassroomId(1)).toBe("c-1");
    expect(storage.setItem).toHaveBeenCalledWith("qjudge:last-classroom:1", "c-1");
  });

  it("keeps users separate", () => {
    rememberLastClassroom(1, "c-1");
    rememberLastClassroom(2, "c-2");
    expect(readLastClassroomId(1)).toBe("c-1");
    expect(readLastClassroomId(2)).toBe("c-2");
    expect(readLastClassroomId(3)).toBeNull();
  });

  it("forget only clears a matching id", () => {
    rememberLastClassroom(1, "c-1");
    forgetLastClassroom(1, "other");
    expect(readLastClassroomId(1)).toBe("c-1");
    forgetLastClassroom(1, "c-1");
    expect(readLastClassroomId(1)).toBeNull();
  });

  it("never throws when storage throws", () => {
    const boom = () => {
      throw new Error("denied");
    };
    storage.getItem.mockImplementation(boom);
    storage.setItem.mockImplementation(boom);
    storage.removeItem.mockImplementation(boom);
    expect(readLastClassroomId(1)).toBeNull();
    expect(() => rememberLastClassroom(1, "c-1")).not.toThrow();
    expect(() => forgetLastClassroom(1, "c-1")).not.toThrow();
  });
});
