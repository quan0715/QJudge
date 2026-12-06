import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GradeAppeal } from "@/core/entities/gradeAppeal.entity";
import { getGradeAppeals } from "@/infrastructure/api/repositories/gradeAppeals.repository";
import { useGradeAppeals } from "./useGradeAppeals";

vi.mock("@/infrastructure/api/repositories/gradeAppeals.repository", () => ({ getGradeAppeals: vi.fn() }));

const appeal = { id: 1, status: "open", waiting_for: "staff" } as GradeAppeal;

it("shares an update with every view of the same contest's appeals", async () => {
  vi.mocked(getGradeAppeals).mockResolvedValue([appeal]);
  const grading = renderHook(() => useGradeAppeals("c1", true));
  const topBar = renderHook(() => useGradeAppeals("c1", true));
  const other = renderHook(() => useGradeAppeals("c2", true));
  await waitFor(() => expect(topBar.result.current.appeals).toEqual([appeal]));
  await waitFor(() => expect(other.result.current.appeals).toEqual([appeal]));
  act(() => grading.result.current.updateAppeal({ ...appeal, waiting_for: "student" }));
  expect(topBar.result.current.appeals[0].waiting_for).toBe("student");
  expect(other.result.current.appeals[0].waiting_for).toBe("staff");
});
