# Kit Policy (QJudge Edu)

The kit in `frontend/src/shared/ui/kit` provides Edu-specific components and wrappers. Prefer installed public `@popcornt/ui` components and icons for new or migrated controls. Preserve the kit entry point on existing kit screens. Import it from `@/shared/ui/kit`, and read each component's props in its source; this file holds the rules, not an API copy.

## Components

| Need | Kit component |
| --- | --- |
| Action | `Button` (`kind` primary / secondary / ghost / danger, `size` md / sm) |
| Top bar and its actions | `FlushToolbar` with `ToolbarBrand`, `ToolbarSegment`, `ToolbarDivider`, `ToolbarSpacer` |
| Top bar of a panel, drawer or dialog | `PanelBar` with `PanelBarTitle`, `PanelBarMeta` and square `ToolbarSegment`s |
| App frame and mobile drawer | `AppShell`, `AppShellMenuButton`, `useAppShellDrawer` |
| Switching classroom or exam | `Switcher` (Radix dropdown menu) |
| Confirmation | `ConfirmDialog` (Radix dialog) |
| Page and section headings | `PageHeader`, `SectionHeader` |
| List rows | `ListRow` |
| State | `StatusIndicator` (see `ui-visual-restraint.md` §7) |
| Neutral label | `Tag` (not for state) |
| Large figures and grades | `Numeral` (`ink` only for the published grade) |
| Exam lifecycle steps | `LifecycleStep` |
| Single choice | `RadioGroup` for visible options, `Select` for a native menu |
| Multiple choices | `Choice` with `type="checkbox"` |
| Toggle | `Switch` |
| Initial content | `SkeletonBlock`, `SkeletonLine` |
| Pending operation | `Spinner` with a localized label |
| Contextual feedback | `Notice` with a title and optional details |

Question types use `@/shared/ui/questionType`; entity icons use `@/shared/ui/avatar`.

Kit components are general-purpose. Build them from composable parts (a shell plus optional parts the screen arranges), not one component with a fixed layout. Copy, counts, icons and sizes come from the caller; a kit component holds no product text and no layout that only one screen needs. Every part accepts `className` and passes native attributes through.

If a pattern repeats and the kit lacks it, add it to the kit with a test. Build dialogs, menus and popovers on Radix primitives (`@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`), so focus trapping and keyboard behaviour come from Radix. Don't hand-roll them.

## Tokens

- Teacher screens use `--qj-*` from `shared/ui/kit/tokens.scss`, which `main.tsx` loads once. Dark mode follows `[data-carbon-theme="g100"]`.
- The student answering workspace (`StudentExamWorkspace`) uses the same `--qj-*` tokens.
- Spacing is `--qj-space-1` to `--qj-space-7` (4 to 48px). Radius is `--qj-radius-sm` (6px: buttons, tags) and `--qj-radius-md` (10px: panels). Grids and list rows stay square. Top bars are `--qj-bar` (40px) plus a 1px rule. Panel, drawer and dialog bars use `PanelBar`, so they line up with the page bar.
- Colour comes from tokens only. The brand blue (`--qj-brand`) is the primary data colour. Green, amber and red are semantic and used sparingly; the red pen (`--qj-ink`) marks published grades only. Heat maps use `--qj-heat-1` to `--qj-heat-5`.
- Don't write hex values, Carbon spacing (`layout.$spacing-*`) or `--cds-*` colours in kit-styled SCSS.

## Carbon inside kit screens

A Carbon component may be used inside a kit screen only when neither the kit nor the installed `@popcornt/ui` provides an equivalent and extending the shared library is impractical. Render it inside an element that includes `@include tokens.qj-carbon-remap;` (`AppShell` already does), so its `--cds-*` colours resolve to `--qj-*`. Don't restyle its internals; if it needs more than the remap, it is a sign to add a kit component.

## Visual language

- Separate levels with type size and weight, and with whitespace — not with stacked cards or borders.
- Show selection with a light background and weight, never a coloured side stripe.
- Display no reminder or explanatory copy; show messages only for errors.
- Each screen has one top bar.

The details and the review checklist are in `ui-visual-restraint.md`; the `qjudge-ui-taste-review` and `qjudge-ux-core-review` skills produce review reports against them.

## Verification

Run component tests for behaviour (`*.test.tsx` next to each kit component). Look at the rendered screen in light and dark mode at the sizes the change touches. `lint-ui-primitives.js` checks state and question-type usage; the Carbon gates catch only Carbon blockers, not kit token misuse.
