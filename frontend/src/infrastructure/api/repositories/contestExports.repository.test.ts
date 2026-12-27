import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { httpClient } from "../http.client";
import { downloadContestFile, downloadExamPaperFile, downloadMyReport, exportContestResults } from "./contestExports.repository";
import { downloadParticipantReport } from "./contestParticipants.repository";

vi.mock("../http.client", () => ({ httpClient: { get: vi.fn() } }));

const get = vi.mocked(httpClient.get);
const files: string[] = [];
const revoke = vi.fn();

function respond(disposition?: string) {
  get.mockResolvedValueOnce(new Response("file", {
    headers: disposition ? { "Content-Disposition": disposition } : {},
  }));
}

beforeEach(() => {
  files.length = 0;
  get.mockReset();
  revoke.mockClear();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:download";
    static revokeObjectURL = revoke;
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
    files.push(this.download);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("contest exports", () => {
  it("keeps filenames, query order and object URL cleanup for each attachment", async () => {
    respond('attachment; filename="ignored.csv"');
    await exportContestResults("c");
    respond();
    await downloadMyReport("c");
    respond('attachment; filename="student.pdf"');
    await downloadParticipantReport("c", 7, "en", 2);
    respond();
    await downloadExamPaperFile("c", "answer", "en", 0.5, true);

    expect(files).toEqual(["contest_c_results.csv", "my_report_c.pdf", "student.pdf", "exam_c_answer.pdf"]);
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/contests/c/export_results/",
      "/api/v1/contests/c/my_report/?language=zh-TW",
      "/api/v1/contests/c/participants/7/report/?language=en&scale=2",
      "/api/v1/contests/c/exam-questions/export-paper/?mode=answer&language=en&include_answer_area=true&scale=0.5",
    ]);
    for (const [, options] of get.mock.calls) expect(options).toEqual({ headers: { Accept: "*/*" } });
    expect(revoke).toHaveBeenCalledTimes(4);
    expect(document.querySelector('a[href="blob:download"]')).toBeNull();
  });

  it.each([
    ["filename=legacy.pdf; filename*=UTF-8''%E6%9C%9F%E6%9C%AB%20A.pdf", "期末 A.pdf"],
    ["filename*=UTF-8''%ZZ; filename=fallback.pdf; size=90", "fallback.pdf"],
    ['FILENAME="report; 1.pdf"; size=90', "report; 1.pdf"],
    ["filename*=UTF-8''..%2Fprivate.pdf", "my_report_c.pdf"],
    ["filename*=UTF-8''bad%00name.pdf", "my_report_c.pdf"],
    ['filename=""', "my_report_c.pdf"],
  ])("reads the report filename from %s", async (parameters, expected) => {
    respond("attachment; " + parameters);
    await downloadMyReport("c");
    expect(files).toEqual([expected]);
  });

  it("does not leak a temporary link when the browser refuses a download", async () => {
    respond();
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => { throw new Error("blocked"); });
    await expect(downloadMyReport("c")).rejects.toThrow("blocked");
    expect(revoke).toHaveBeenCalledWith("blob:download");
    expect(document.querySelector('a[href="blob:download"]')).toBeNull();
  });

  it("uses the next readable teacher error when error is an object without a message", async () => {
    get.mockResolvedValueOnce(new Response(JSON.stringify({ error: {}, detail: "Unavailable" }), { status: 400 }));
    await expect(downloadParticipantReport("c", 7)).rejects.toThrow("Unavailable");
  });

  it("returns the coding file to the dialog, with PDF options only on PDFs", async () => {
    respond();
    expect(await downloadContestFile("c", "markdown", "en", 3, "compact")).toBeTruthy();
    respond();
    await downloadContestFile("c", "pdf", "ja", 1.25, "compact");
    respond();
    await downloadContestFile("c", "pdf", "ko", 1, "normal", "ko");
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/contests/c/download/?file_format=markdown&language=en",
      "/api/v1/contests/c/download/?file_format=pdf&language=ja&scale=1.25&layout=compact",
      "/api/v1/contests/c/download/?file_format=pdf&language=ko&question_language=ko",
    ]);
    expect(files).toHaveLength(0);
  });

  it("rejects invalid PDF scales before requesting a file", async () => {
    await expect(downloadMyReport("c", "en", 0.49)).rejects.toThrow("Scale must be between 0.5 and 2.0");
    await expect(downloadExamPaperFile("c", "question", "en", 2.1)).rejects.toThrow("Scale must be between 0.5 and 2.0");
    await expect(downloadParticipantReport("c", 7, "en", NaN)).rejects.toThrow("Scale");
    expect(get).not.toHaveBeenCalled();
  });

  it("keeps the detailed teacher error and status-only student error", async () => {
    const failure = () => new Response(JSON.stringify({ error: { message: "Not yet published" } }), {
      status: 403, statusText: "Forbidden",
    });
    get.mockResolvedValue(failure());
    await expect(downloadParticipantReport("c", 7)).rejects.toThrow("Not yet published");
    get.mockResolvedValue(failure());
    await expect(downloadMyReport("c")).rejects.toThrow("Download failed: 403 Forbidden");
    await expect(exportContestResults("c")).rejects.toThrow("權限不足");
    expect(files).toHaveLength(0);
  });
});
