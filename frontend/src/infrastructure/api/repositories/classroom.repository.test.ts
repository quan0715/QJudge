import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  exportClassroomGradebook,
  getClassroom,
  getClassroomGradebook,
  getClassroomMyResults,
  regenerateCode,
  updateMemberRole,
} from "./classroom.repository";
import { EnvelopeError } from "@/infrastructure/api/envelope";

describe("updateMemberRole", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("patches member detail with role", async () => {
    const classroomId = "924abae8-bf3a-4479-8e38-bfbdfe9ea0fa";
    const userId = 54;

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { detail: "Member role updated." }, meta: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(await updateMemberRole(classroomId, userId, "ta")).toEqual({ detail: "Member role updated." });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/classrooms/${classroomId}/members/${userId}/`);
    expect(options.method).toBe("PATCH");
    expect(options.credentials).toBe("include");
    expect(JSON.parse(options.body as string)).toEqual({ role: "ta" });
    const headers = options.headers as Headers;
    expect(headers.get("Content-Type")).toBe("application/json");
  });
});

describe("regenerateCode", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts to invite-code without legacy toggle payload", async () => {
    const classroomId = "924abae8-bf3a-4479-8e38-bfbdfe9ea0fa";

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { invite_code: "ABCD1234" }, meta: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(await regenerateCode(classroomId)).toEqual({ invite_code: "ABCD1234" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/v1/classrooms/${classroomId}/invite-code/`);
    expect(options.method).toBe("POST");
    expect(options.credentials).toBe("include");
    expect(options.body).toBeUndefined();
  });
});

describe("getClassroomGradebook", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches the gradebook and maps snake_case to camelCase", async () => {
    const classroomId = "924abae8-bf3a-4479-8e38-bfbdfe9ea0fa";

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: {
          contests: [
            {
              id: "12",
              name: "Lab 1",
              contest_type: "coding",
              start_time: null,
              max_score: 300,
            },
            {
              id: "13",
              name: "Midterm",
              contest_type: "paper_exam",
              start_time: "2026-10-01T02:00:00Z",
              max_score: 100,
            },
          ],
          students: [
            {
              user_id: 5,
              username: "110550001",
              display_name: "王小明",
              scores: { "12": 300, "13": null },
            },
          ],
        }, meta: {} }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const gradebook = await getClassroomGradebook(classroomId);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      `/api/v1/classrooms/${classroomId}/gradebook/`,
    );
    expect(gradebook).toEqual({
      contests: [
        {
          id: "12",
          name: "Lab 1",
          contestType: "coding",
          startTime: null,
          maxScore: 300,
        },
        {
          id: "13",
          name: "Midterm",
          contestType: "paper_exam",
          startTime: "2026-10-01T02:00:00Z",
          maxScore: 100,
        },
      ],
      students: [
        {
          userId: 5,
          username: "110550001",
          displayName: "王小明",
          scores: { "12": 300, "13": null },
        },
      ],
    });
  });
});

describe("exportClassroomGradebook", () => {
  const fetchMock = vi.fn();
  const createObjectURL = vi.fn(() => "blob:gradebook");
  const revokeObjectURL = vi.fn();
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let clickSpy: ReturnType<typeof vi.spyOn>;
  let downloadedNames: string[];

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    downloadedNames = [];
    clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedNames.push(this.download);
      });
  });

  afterEach(() => {
    clickSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.unstubAllGlobals();
  });

  it("downloads the csv using the filename from Content-Disposition", async () => {
    const classroomId = "924abae8-bf3a-4479-8e38-bfbdfe9ea0fa";

    fetchMock.mockResolvedValueOnce(
      new Response("學號,姓名\n110550001,王小明\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition":
            'attachment; filename="classroom_A_gradebook.csv"',
        },
      }),
    );

    await exportClassroomGradebook(classroomId);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      `/api/v1/classrooms/${classroomId}/gradebook/export/`,
    );
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadedNames).toEqual(["classroom_A_gradebook.csv"]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:gradebook");
  });

  it("decodes a percent-encoded filename* so non-ASCII classroom names survive", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("a,b\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition":
            "attachment; filename*=utf-8''classroom_%E7%A8%8B%E5%BC%8F%E8%A8%AD%E8%A8%88%EF%BC%88%E4%B8%80%EF%BC%89_gradebook.csv",
        },
      }),
    );

    await exportClassroomGradebook("924abae8-bf3a-4479-8e38-bfbdfe9ea0fa");

    expect(downloadedNames).toEqual(["classroom_程式設計（一）_gradebook.csv"]);
  });

  it("falls back to a default filename without Content-Disposition", async () => {
    const classroomId = "924abae8-bf3a-4479-8e38-bfbdfe9ea0fa";

    fetchMock.mockResolvedValueOnce(
      new Response("a,b\n", {
        status: 200,
        headers: { "Content-Type": "text/csv" },
      }),
    );

    await exportClassroomGradebook(classroomId);

    expect(downloadedNames).toEqual([`classroom_${classroomId}_gradebook.csv`]);
  });

  it("rejects when the server responds 403", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(exportClassroomGradebook("any-id")).rejects.toThrow();
    expect(clickSpy).not.toHaveBeenCalled();
  });
});

describe("classroom wire contract", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a legacy body rather than showing an empty classroom list", async () => {
    const { getClassrooms } = await import("./classroom.repository");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ results: [] })));
    await expect(getClassrooms()).rejects.toMatchObject({ code: "envelope_malformed" });
  });

  it("reads the canonical empty list", async () => {
    const { getClassrooms } = await import("./classroom.repository");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ data: [], meta: { pagination: { count: 0, next: null, previous: null } } })));
    expect(await getClassrooms()).toEqual([]);
  });

  it("reads delete acknowledgement and surfaces canonical permission errors", async () => {
    const { deleteClassroom } = await import("./classroom.repository");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ data: null, meta: {} })));
    await expect(deleteClassroom("room")).resolves.toBeUndefined();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      errors: [{ code: "permission_denied", message: "Denied", field: null, details: {} }], meta: {},
    }), { status: 403 }));
    await expect(deleteClassroom("room")).rejects.toMatchObject({ status: 403, code: "permission_denied" });
  });
});

it("reads all classroom pages using canonical pagination metadata", async () => {
  const { getClassrooms } = await import("./classroom.repository");
  vi.stubGlobal("fetch", async (url: string) => {
    const second = new URL(url, "http://localhost").searchParams.get("page") === "2";
    return new Response(JSON.stringify({ data: [{ uuid: second ? "c2" : "c1", name: "Class" }],
      meta: { pagination: { count: 2, next: second ? null : "/api/v1/classrooms/?page=2", previous: second ? "/api/v1/classrooms/" : null } } }));
  });
  try {
    expect((await getClassrooms()).map(row => row.id)).toEqual(["c1", "c2"]);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("getClassroom", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([403, 404])("returns undefined on %i", async (status) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status }));
    expect(await getClassroom("c-1")).toBeUndefined();
  });

  it("rejects with EnvelopeError carrying the status on 500", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          errors: [{ code: "server_error", message: "boom", field: null, details: {} }],
          meta: {},
        }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      ),
    );
    const error = await getClassroom("c-1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EnvelopeError);
    expect((error as EnvelopeError).status).toBe(500);
  });
});

describe("getClassroomMyResults", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches my results and maps them", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [{ contest_id: "x1", submitted: true, score: 86, max_score: 100 }],
          meta: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const results = await getClassroomMyResults("c1");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/classrooms/c1/my-results/");
    expect(results).toEqual([{ contestId: "x1", submitted: true, score: 86, maxScore: 100 }]);
  });

  it("rejects when the server responds 403", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "no" } }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(getClassroomMyResults("c1")).rejects.toBeInstanceOf(EnvelopeError);
  });
});
