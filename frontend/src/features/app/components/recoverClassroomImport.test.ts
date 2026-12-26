import { afterEach, expect, it, vi } from "vitest";
import { recoverClassroomImport } from "./recoverClassroomImport";

const failure = new TypeError("Failed to fetch dynamically imported module: /assets/ClassroomDetailScreen-old.js");
const html = (name: string) => '<script type="module" src="/assets/' + name + '.js"></script>';
const original = location.href;

function setup(path: string, next = "new") {
  history.replaceState(null, "", path);
  document.head.insertAdjacentHTML("beforeend", html("old"));
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true, headers: { get: () => "text/html" }, text: async () => html(next),
  })));
  return vi.fn();
}

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", original);
  document.head.querySelector('script[src="/assets/old.js"]')?.remove();
  sessionStorage.removeItem("qjudge:classroom:import-recovery");
});

it("reloads a stale classroom only once even for simultaneous import failures", async () => {
  const reload = setup("/classrooms/abc?panel=exams");
  await Promise.all([recoverClassroomImport(failure, reload), recoverClassroomImport(failure, reload)]);
  await recoverClassroomImport(failure, reload);
  expect(reload).toHaveBeenCalledTimes(1);
});

it.each(["/classrooms/abc/contest/def/solve", "/classrooms/abc/settings", "/question-banks"])(
  "leaves protected routes alone: %s", async (path) => {
    const reload = setup(path);
    await recoverClassroomImport(failure, reload);
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  },
);

it("does not reload on transient outages or application errors", async () => {
  const reload = setup("/classrooms", "old");
  await recoverClassroomImport(new Error("render failed"), reload);
  expect(fetch).not.toHaveBeenCalled();
  await recoverClassroomImport(failure, reload);
  expect(reload).not.toHaveBeenCalled();
});

it("cancels recovery if the student starts an exam during the check", async () => {
  const reload = setup("/classrooms/abc");
  const probe = recoverClassroomImport(failure, reload);
  history.replaceState(null, "", "/classrooms/abc/contest/def/solve");
  await probe;
  expect(reload).not.toHaveBeenCalled();
});

it("does not probe or reload an offline classroom", async () => {
  const reload = setup("/classrooms/abc");
  vi.stubGlobal("navigator", { onLine: false });
  await recoverClassroomImport(failure, reload);
  expect(fetch).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});

it("keeps the current page if connectivity drops during an update check", async () => {
  const reload = setup("/classrooms/abc");
  const probe = recoverClassroomImport(failure, reload);
  vi.stubGlobal("navigator", { onLine: false });
  await probe;
  expect(reload).not.toHaveBeenCalled();
});
