#!/usr/bin/env node
"use strict";

/**
 * Keeps status and question-type displays on their shared primitives.
 *
 * Status:        StatusIndicator / data-status-tone (shared/ui/kit) + one tone map per domain.
 * Question type: QuestionType / useQuestionTypeLabel / QUESTION_KIND_ICON (shared/ui/questionType).
 *
 * New code that rebuilds either one fails. Files listed in ALLOWLIST predate the rule;
 * remove an entry once its file is migrated.
 */

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(`Usage: node lint-ui-primitives.js [--root <path>]

Options:
  --root <path>  Source root (default: frontend/src)
  --help         Show this help
`);
  process.exit(0);
}
for (let index = 0; index < args.length; index += 1) {
  if (args[index] !== "--root") {
    console.error(`Unknown option: ${args[index]}`);
    process.exit(2);
  }
  if (index + 1 >= args.length || args[index + 1].startsWith("--")) {
    console.error("Missing value for option: --root");
    process.exit(2);
  }
  index += 1;
}
const rootIndex = args.indexOf("--root");
const root = path.resolve(process.cwd(), rootIndex === -1 ? "frontend/src" : args[rootIndex + 1]);
if (!fs.existsSync(root)) {
  console.error(`Source root does not exist: ${root}`);
  process.exit(2);
}

const RULES = [
  {
    id: "status-attribute",
    files: /\.tsx$/,
    owner: /^shared\/ui\/kit\//,
    pattern: /\bdata-status=/,
    message:
      "Own status styling via data-status. Use <StatusIndicator tone> or data-status-tone (shared/ui/kit) and a tone map.",
  },
  {
    id: "status-component",
    files: /\.tsx$/,
    owner: /^shared\/ui\/kit\//,
    pattern: /\b(?:function|const)\s+(?:[A-Z]\w*)?Status(?:Pill|Dot|Badge|Chip|Tag|Light)\b/,
    // A domain wrapper built on StatusIndicator (e.g. GradeAppealStatusTag) is fine.
    exempt: /\bStatusIndicator\b/,
    message: "Local status pill/dot/badge. Use <StatusIndicator> from @/shared/ui/kit.",
  },
  {
    id: "question-type-visual",
    files: /\.(ts|tsx)$/,
    owner: /^shared\/ui\//,
    pattern: /from\s+["']@\/shared\/ui\/examQuestionTypeVisual["']/,
    message: "Deprecated icon map. Use QUESTION_KIND_ICON or <QuestionType> from @/shared/ui/questionType.",
  },
  {
    id: "question-type-label",
    files: /\.(ts|tsx)$/,
    owner: /^shared\/ui\/questionType\//,
    pattern: /questionType\.label\.|answering\.questionTypes\.|\bQUESTION_TYPE_LABELS?\s*[:=]/,
    message:
      "Own question-type label. Use <QuestionType display=\"label\"> or useQuestionTypeLabel() from @/shared/ui/questionType.",
  },
];

/** Files that predate the rule. Each entry says why it is still here. */
const ALLOWLIST = {
  "status-attribute": [
    // Student runtime: styled with the --ex-* answering palette, not the kit tokens.
    "features/app/components/SideMenuContestRuntimeSection.tsx",
    "features/contest/screens/precheck/ExamPrecheckScreen.tsx",
  ],
  "status-component": [
    // Student answering workspace (--ex-* palette).
    "features/contest/components/layout/ExamWorkspacePanels.tsx",
    // Judge verdicts (AC/WA/TLE…) have their own source of truth in core/config/status.config.
    "shared/ui/tag/SubmissionStatusBadge.tsx",
  ],
  "question-type-visual": [
    // No importers; slated for deletion.
    "features/contest/screens/settings/grading/QuestionSidebarScreen.tsx",
    "features/contest/screens/settings/grading/GradingByStudentTabScreen.tsx",
    // Question editor, owned by the exam compose work in progress.
    "features/contest/screens/settings/workbench/edit/WorkbenchEditScreen.tsx",
    "features/contest/screens/settings/workbench/edit/WorkbenchEditRailEntry.tsx",
    "features/contest/screens/settings/workbench/edit/WorkbenchQuestionTypeMenu.tsx",
  ],
  "question-type-label": [
    // Non-React accessor with static fallbacks.
    "features/contest/constants/examLabels.ts",
    // No importers; slated for deletion.
    "features/contest/components/participants/ParticipantAnswerReport.tsx",
    // Question editor, owned by the exam compose work in progress.
    "features/contest/screens/settings/workbench/edit/editRailModel.ts",
    "features/contest/screens/settings/workbench/edit/WorkbenchEditScreen.tsx",
    "features/contest/screens/settings/workbench/edit/WorkbenchGroupEditor.tsx",
    "features/contest/screens/settings/workbench/edit/WorkbenchQuestionTypeMenu.tsx",
  ],
};

const SKIP = /\.(test|spec|stories)\.(ts|tsx)$/;

function walk(directory, out) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const item = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(item, out);
    else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !SKIP.test(entry.name)) out.push(item);
  }
  return out;
}

const violations = [];
const hits = new Map(RULES.map((rule) => [rule.id, new Set()]));

for (const file of walk(root, [])) {
  const relative = path.relative(root, file).split(path.sep).join("/");
  const source = fs.readFileSync(file, "utf8");
  const lines = source.split("\n");
  for (const rule of RULES) {
    if (!rule.files.test(relative) || rule.owner.test(relative)) continue;
    if (rule.exempt && rule.exempt.test(source)) continue;
    lines.forEach((line, index) => {
      if (!rule.pattern.test(line)) return;
      hits.get(rule.id).add(relative);
      if ((ALLOWLIST[rule.id] || []).includes(relative)) return;
      violations.push(`${relative}:${index + 1} [${rule.id}] ${rule.message}`);
    });
  }
}

for (const rule of RULES) {
  for (const entry of ALLOWLIST[rule.id] || []) {
    if (fs.existsSync(path.join(root, entry)) && !hits.get(rule.id).has(entry)) {
      console.log(`note: ${entry} no longer needs its [${rule.id}] allowlist entry.`);
    }
  }
}

if (violations.length > 0) {
  console.error(`UI primitives check failed (${violations.length}):\n${violations.join("\n")}`);
  process.exit(1);
}
console.log("UI primitives check passed.");
