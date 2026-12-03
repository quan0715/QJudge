import { describe, expect, it } from "vitest";

import type { BoundContestDto } from "@/infrastructure/api/dto/classroom.dto";
import { mapBoundContestDto, mapClassroomMyResultDto } from "./classroom.mapper";

const boundContestDto: BoundContestDto = {
  contest_id: "c1",
  contest_name: "Midterm",
  contest_description: "",
  contest_status: "published",
  contest_type: "coding",
  contest_start_time: "2026-12-03T05:00:00Z",
  contest_end_time: "2026-12-03T07:00:00Z",
  contest_owner_username: "teacher",
  participant_count: 32,
  bound_at: "2026-11-01T00:00:00Z",
};

describe("mapBoundContestDto", () => {
  it("maps submitted_count", () => {
    expect(mapBoundContestDto({ ...boundContestDto, submitted_count: 2 }).submittedCount).toBe(2);
  });

  it("maps a missing submitted_count to null", () => {
    expect(mapBoundContestDto(boundContestDto).submittedCount).toBeNull();
  });
});

describe("mapClassroomMyResultDto", () => {
  it("keeps a zero score", () => {
    expect(
      mapClassroomMyResultDto({ contest_id: "c1", submitted: true, score: 0, max_score: 10 }),
    ).toEqual({ contestId: "c1", submitted: true, score: 0, maxScore: 10 });
  });

  it("keeps hidden scores as null", () => {
    expect(
      mapClassroomMyResultDto({ contest_id: "c1", submitted: false, score: null, max_score: null }),
    ).toEqual({ contestId: "c1", submitted: false, score: null, maxScore: null });
  });
});
