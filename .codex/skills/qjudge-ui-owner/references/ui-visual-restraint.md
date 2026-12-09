# QJudge UI Visual Restraint & Copy Standards

Design and review standard for QJudge teacher/admin workspaces (`frontend/src/features/contest`, `classroom`, `question-banks`). Apply these rules automatically when implementing or reviewing any screen—the user should never have to ask for visual noise cleanup manually.

## 1. Zero Redundant Copy (重複資訊零容忍)

- **TopBar owns page identity**: TopBar breadcrumbs already display the classroom and exam name (e.g. `計概小考`). Never repeat the exam title or publish badge in L2 drill-in headers (`ExamStepHeader[data-mode="drill"]`).
- **Never prefix Hero status with the step/tab name**: A section already inside its tab or labeled by `aria-label` must show only the state (`已公布`, `批改完成`, `考試已結束`), never `監考 考試已結束` or `批改 批改完成`.
- **Never duplicate an active tab label as a panel heading**: If `.modes` tabs (`考生名單` / `異常與事件`, `各題批改進度` / `成績申訴`, `各題表現` / `熱點`) already sit in `.panelHead`, put the tabs on the left and remove any redundant `<h2>` on the opposite side that repeats the selected tab name. Also never reuse `總覽` for a sub-tab when TopBar already has `總覽` (use `各題表現`).
- **Never mirror summary counts in two adjacent sections**: Do not display identical breakdowns twice in neighboring blocks (e.g. difficulty chips above bars, status stats above mini-bars that show the same counts, or duplicate `62 人` / `總人數` labels).
- **Omit zero-valued exception counters**: In dense metadata rows (e.g. `ResultsOverview`), omit counts that are `0` (`未作答 0`, `0 分 0`); show only non-zero exceptions.
- **Remove filler and teaching sentences**: Delete explanatory helper copy on self-explanatory controls, empty states (`—` instead of `尚未填寫…`), drawer intros, or buttons whose click opens a confirmation dialog explaining consequences.
- **Avoid redundant parent headings**: Do not stack parent labels (`題目內容`, `參考答案與詳解`, `作答內容`) immediately over self-labeled inner blocks (`正確答案`, `詳解`) or panels that already carry that heading.

## 2. Icon-First Utility Controls

- Repeated inline edit cues (`✎ 編輯` on multiple cards) use a quiet `<Edit />` icon alone (brightening on hover), relying on the enclosing card button's accessible label.
- Utility actions such as refresh (`<Renew />`) and secondary table filters (`<Filter />`) render as `hasIconOnly` / icon-only ghost buttons with `iconDescription` / `aria-label` (show a quiet indicator only when a filter is active).
- Navigation entry tiles that already carry a clear title (`準備`, `監考`, `批改`, `成績`) end with `<ArrowRight />` alone rather than `前往 XX →`.

## 3. Strict Hierarchy & Action Placement

- **TopBar (`ExamTopBar`) owns exam-wide utilities**: `匯出檔案` and `考試預覽` live exclusively in `ExamTopBar`. Never duplicate them inside sub-workbench overflow (`⋮`) menus or L1 hero panels.
- **Keep destructive entity actions out of workflow dashboards**: Actions such as `刪除考試` do not belong in the workflow footer of `PublishStep`; place them inside the `編輯考試資訊` drawer danger section (`PrepareDrawer`).
- **Merge L2 workbench toolbars into the L2 drill header**: Do not stack a second summary/control bar directly below `ExamStepHeader[data-mode="drill"]`. Portal live summary text, grid-size toggles, and refresh buttons into `ExamHeaderActions`.
- **Consolidate non-active notices**: When a workbench is outside the exam window or empty by state, show a single consolidated notice instead of stacking status + network error + empty-roster messages.
- **Hide single-option filter bars**: When quick filter chips would only have one option (`全部`), hide the chip group entirely.

## 4. Surface & Typography Restraint

- **No decorative side-border accent stripes**: Never add `border-left` / `box-shadow: inset <N>px 0 ...` accent stripes on cards, list items, callouts, notes, or active nav states. Keep structural 1px layout dividers only.
- **Flush 1px hairline grids over pill cards**: Structured item overviews and list rows stay square (`border-radius: 0`, `gap: 0`) with shared 1px hairline grid borders (`box-shadow` / `border-right` + `border-bottom`). Panels and floating surfaces use `--qj-radius-md` (10px); buttons and tags use `--qj-radius-sm` (6px).
- **Quiet status indicators over pills**: Routine row states and step status readouts use `StatusIndicator` (coloured icon + plain text), not boxed pill tags or hand-made dots. See §7.
- **Restrained font weights**: Default body/names/table headers to `400`, reserving `500` for key numeric readouts and primary headings.

## 5. Pre-Delivery Visual Review Checklist

Before marking any UI PR or screen refactor complete, verify each point (in light and dark mode screenshots where available):
1. Does TopBar already show this title, or can an L2 header title be removed?
2. Does any card, hero, or panel repeat the active step/tab name?
3. Are there two sibling bars or headings stacked where one belongs in `ExamHeaderActions` or `.panelHead`?
4. Do any repeated text labels (`編輯`, `重新整理`, `前往 XX`) work cleaner as icons?
5. Are `匯出檔案` / `考試預覽` / `刪除考試` strictly in their canonical tier?
6. Are zero-value counters, routine card footers, or 1-option filter groups adding noise?
7. Do all panels avoid decorative `border-left` stripes and heavy pill badges?
8. Did we inspect actual rendered screenshots across Desktop (`1440×900`, light + dark), Portrait Tablet (`820×1180`), and Mobile (`390×844`) with zero horizontal overflow (`scrollWidth <= innerWidth`)?
9. Do progress/completion percentages never round up to `100%` while pending items remain (`pending > 0 -> <= 99%`)?

## 6. Responsive Tiers & Multi-Viewport Discipline

- **Three layout tiers**: desktop (`> 1056px`), portrait tablet (`641px–1056px`), mobile (`<= 672px`, the `AppShell` drawer breakpoint). Check every changed screen at one size in each tier it affects, with zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`). The exact geometry lives in each screen's SCSS; don't copy pixel values into this file.
- **Desktop**: the top bar, switcher, breadcrumb and actions share one 40px row (`--qj-bar`). Split dashboards put summary and settings on one side and the primary state block (hero) on the other.
- **Tablet**: headers may wrap to two rows, but tab bars stay one full-width row. Entry tiles keep a symmetric grid (2×2 rather than 1×4). When a split dashboard stacks, the hero and its primary action come first.
- **Mobile**: workspace navigation moves into the `AppShell` push-aside drawer; the top bar keeps only the menu button, brand and personal actions. Side-by-side rails become single scrollable columns, and secondary table columns drop out. The page's primary action becomes a floating button (see `mobile-actions.md`).
- **Classroom header**: the classroom `EntityMark` sits above the class name at every size; the header meta shows the description, not member counts.
- **Chart & SVG stability**: inline SVG rings and donuts in flex containers declare explicit pixel `width` and `height`, so WebKit/iPadOS never collapses them.
- **Honest completion rounding**: progress percentages (`completionPercent`, `GradingRing`) cap at `99%` while `pending > 0`, so `747/749` never reads `100%`.

## 7. Shared Display Primitives (one implementation each)

Status and question type each have one implementation. Build on it; never rebuild it per screen. `lint-ui-primitives.js` (CI) fails new copies.

- **Status**: `StatusIndicator` from `@/shared/ui/kit`, with `tone` (`neutral` waits / not started, `accent` in progress or AI output to confirm, `success` settled, `warning` asks for action, `danger` failed / blocked), an optional more specific `icon`, and `iconOnly` for dense cells. Fills, bars, tiles and counts set `data-status-tone` and read `var(--qj-status)` / `var(--qj-status-soft)`; no screen-owned `data-status` colours, hex values or dot pseudo-elements.
- **One tone map per domain**: map domain states to a `StatusSpec` once — `features/contest/constants/statusTones.ts` for exam, contest, connection, checks and appeals, or beside the model (`CASE_STATUS`, `GRADE_BUCKET_STATUS`, `BATCH_STATUS`). Spread the spec: `<StatusIndicator {...EXAM_STATUS[status]}>`. A domain wrapper such as `GradeAppealStatusTag` is fine when it renders `StatusIndicator`.
- **Question type**: `<QuestionType type display>` from `@/shared/ui/questionType` — `icon-label` (default), `label`, or `icon` (named by its label; `decorative` when the surrounding control already names the question). Plain strings come from `useQuestionTypeLabel()`; icons from `QUESTION_KIND_ICON`. No local label maps, raw `questionType.label.*` / `answering.questionTypes.*` keys or per-screen coloured type tags.
- **Out of scope**: data-viz scales (score bands, heatmaps), notice banners, and judge verdicts (`SubmissionStatusBadge`, sourced from `core/config/status.config`).
