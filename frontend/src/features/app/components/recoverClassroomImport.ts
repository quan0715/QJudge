const failure = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;
const classroom = /^\/classrooms(?:\/[^/]+)?\/?$/;
const key = "qjudge:classroom:import-recovery";
const entry = (doc: Document) =>
  doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute("src");

// Limit automatic recovery to classroom landing/detail. Never reload the
// exam runtime, an editor, or a different page reached during the request.
export async function recoverClassroomImport(error: Error, reload = () => location.reload()) {
  const original = location.href;
  if (!classroom.test(location.pathname) || !failure.test(error.message) || !navigator.onLine) return;
  const current = entry(document);
  if (!current) return;
  try {
    const recent = () => Date.now() - Number(sessionStorage.getItem(key)) < 60000;
    if (recent()) return;
    const response = await fetch("/index.html", {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return;
    const next = entry(new DOMParser().parseFromString(await response.text(), "text/html"));
    if (!next || next === current || !navigator.onLine || location.href !== original || recent()) return;
    sessionStorage.setItem(key, String(Date.now()));
    reload();
  } catch {
    // Offline, blocked storage or a failed version probe: keep the manual fallback.
  }
}
