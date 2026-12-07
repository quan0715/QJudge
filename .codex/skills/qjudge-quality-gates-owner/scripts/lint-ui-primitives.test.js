"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const test = require("node:test");

const script = resolve(__dirname, "lint-ui-primitives.js");

function runFixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), "qjudge-ui-primitives-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [relativePath, content] of Object.entries(files)) {
    const file = join(root, relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return spawnSync(process.execPath, [script, "--root", root], { encoding: "utf8" });
}

test("rejects screen-owned data-status styling", (t) => {
  const result = runFixture(t, {
    "features/exam/Roster.tsx": 'export const Cell = () => <span data-status="paused" />;',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Roster\.tsx:1 \[status-attribute\]/);
});

test("allows data-status-tone, the shared status token hook", (t) => {
  const result = runFixture(t, {
    "features/exam/Roster.tsx": 'export const Cell = () => <span data-status-tone="warning" />;',
  });
  assert.equal(result.status, 0, result.stderr);
});

test("rejects a local status pill", (t) => {
  const result = runFixture(t, {
    "features/exam/Review.tsx": "function StatusPill() { return <span />; }",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[status-component\]/);
});

test("allows a domain status wrapper built on StatusIndicator", (t) => {
  const result = runFixture(t, {
    "features/exam/AppealStatusTag.tsx":
      'import { StatusIndicator } from "@/shared/ui/kit";\nexport function AppealStatusTag() { return <StatusIndicator tone="warning" />; }',
  });
  assert.equal(result.status, 0, result.stderr);
});

test("ignores helpers whose name only contains Status", (t) => {
  const result = runFixture(t, {
    "features/exam/List.tsx": "const getStatusBadge = () => null;",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("rejects raw question-type label keys outside shared/ui/questionType", (t) => {
  const result = runFixture(t, {
    "features/exam/Card.tsx": "t(`common:questionType.label.${type}`);",
    "features/exam/Nav.tsx": 't("answering.questionTypes.coding");',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Card\.tsx:1 \[question-type-label\]/);
  assert.match(result.stderr, /Nav\.tsx:1 \[question-type-label\]/);
});

test("rejects a local question-type label map", (t) => {
  const result = runFixture(t, {
    "features/exam/labels.ts": 'const QUESTION_TYPE_LABEL = { essay: "問答題" };',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[question-type-label\]/);
});

test("lets the questionType module own its label keys", (t) => {
  const result = runFixture(t, {
    "shared/ui/questionType/QuestionType.tsx": "t(`questionType.label.${kind}`);",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("rejects the deprecated question-type icon map outside shared/ui", (t) => {
  const result = runFixture(t, {
    "features/bank/Row.tsx": 'import { EXAM_QUESTION_TYPE_ICON } from "@/shared/ui/examQuestionTypeVisual";',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[question-type-visual\]/);
});

test("skips tests and stories", (t) => {
  const result = runFixture(t, {
    "features/exam/Card.test.tsx": 'expect(t("answering.questionTypes.coding"));',
    "features/exam/Card.stories.tsx": 'const x = <span data-status="paused" />;',
  });
  assert.equal(result.status, 0, result.stderr);
});

test("keeps allowlisted legacy files passing", (t) => {
  const result = runFixture(t, {
    "features/contest/constants/examLabels.ts": 'export const QUESTION_TYPE_LABELS = { essay: "問答題" };',
  });
  assert.equal(result.status, 0, result.stderr);
});
