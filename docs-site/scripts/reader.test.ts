import { staticNotFound } from "./static-not-found";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { readSource } from "../../frontend/docs-source";
import {
  articleLink,
  rankEntries,
} from "../../frontend/src/features/docs/reader/model";

test("Publish translated and fallback articles but never include drafts", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "edu-reader-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "zh-TW"));
  const config = {
    title: "Test",
    siteUrl: "https://docs.example.org",
    locales: ["zh-TW", "en"],
    defaultLocale: "zh-TW",
    fallbackLocale: "zh-TW",
    defaultDoc: "first",
    navigation: [{ title: "Menu", items: ["first"] }],
  };
  fs.writeFileSync(path.join(root, "config.json"), JSON.stringify(config));
  for (const [name, body] of Object.entries({
    first: "# 第一篇\n\nHello",
    other: "# 第二篇",
    private: "---\ndraft: true\n---\n# Not published",
  })) {
    fs.writeFileSync(path.join(root, "zh-TW", name + ".md"), body);
  }
  const { index, snapshot, drafts } = readSource(root, matter);
  assert.deepEqual(drafts, ["zh-TW/private.md"]);
  assert.equal(snapshot.pages.length, 2);
  assert.equal(index.view("en", "private"), undefined);
  assert.equal(index.view("en", "../first"), undefined);
  assert.equal(index.view("fr", "first"), undefined);
  assert.equal(index.routes().length, 4);
  const view = index.view("en", "first")!;
  assert.equal(view.page.contentLocale, "zh-TW");
  assert.equal(view.page.body, "Hello");
  assert.equal(articleLink("#/docs/other", view, false), "/en/docs/other/");
  assert.equal(
    articleLink("other.md#heading", view, true),
    "/docs/other?lang=en#heading",
  );
  assert.equal(
    articleLink("/docs/images/sample.png", view, true),
    "/docs/images/sample.png",
  );
  assert.equal(
    articleLink("https://example.org/test.md", view, true),
    "https://example.org/test.md",
  );
  config.navigation[0].items.push("private");
  fs.writeFileSync(path.join(root, "config.json"), JSON.stringify(config));
  assert.throws(() => readSource(root, matter), /Missing document/);
});
test("Title and path matches precede full-text matches", () => {
  const entries = [
    { slug: "a", title: "Intro", text: "the setup guide" },
    { slug: "b", title: "Setup guide" },
    { slug: "setup", title: "安裝" },
  ];
  assert.deepEqual(
    rankEntries(entries, " SETUP ").map((e) => e.slug),
    ["setup", "b", "a"],
  );
  assert.deepEqual(rankEntries(entries, "安裝"), [entries[2]]);
  assert.deepEqual(rankEntries(entries, "unavailable"), []);
});

test("static 404 keeps page content and styles without starting the router", () => {
  const result = staticNotFound(`<!doctype html><html><head>
    <link rel="stylesheet" href="/style.css">
    <link rel="modulepreload" href="/router.js">
    <script type="module" src="/app.js"></script>
    </head><body><main>Not found</main><script>bootstrap()</script></body></html>`);
  assert.ok(result.includes("<main>Not found</main>"));
  assert.ok(result.includes("/style.css"));
  assert.ok(!result.includes("/router.js"));
  assert.ok(!result.includes("/app.js"));
  assert.ok(!result.includes("bootstrap()"));
});
