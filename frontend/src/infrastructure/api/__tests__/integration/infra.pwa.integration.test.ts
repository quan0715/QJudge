import { expect, it } from "vitest";

const origin = new URL(process.env.API_BASE_URL || "http://localhost:8080").origin;

it("revalidates the installed app and only caches versioned assets indefinitely", async () => {
  const login = await fetch(origin + "/login");
  expect(login.status).toBe(200);
  expect(login.headers.get("cache-control")).toContain("no-cache");
  const html = await login.text();
  const manifestUrl = html.match(/rel="manifest" href="([^"]+)"/)?.[1];
  const entry = html.match(/type="module"[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
  expect(manifestUrl).toBeTruthy();
  expect(entry).toBeTruthy();

  const manifest = await fetch(origin + manifestUrl);
  expect(manifest.headers.get("cache-control")).toContain("no-cache");
  const app = await manifest.json();
  expect(app).toMatchObject({ id: "/", scope: "/", display: "standalone" });
  expect(["/", "/login"]).toContain(app.start_url);
  expect(app.icons.length).toBeGreaterThan(0);
  for (const icon of app.icons) {
    const url = new URL(icon.src, origin);
    expect(url.origin).toBe(origin);
    const response = await fetch(url, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(icon.type);
  }

  const asset = await fetch(origin + entry, { method: "HEAD" });
  expect(asset.status).toBe(200);
  expect(asset.headers.get("content-type")).toContain("javascript");
  expect(asset.headers.get("cache-control")).toContain("immutable");

  const missing = await fetch(origin + "/assets/unavailable-module.js", { method: "HEAD" });
  expect(missing.status).toBe(404);
  expect(missing.headers.get("cache-control")).toContain("no-store");
});
