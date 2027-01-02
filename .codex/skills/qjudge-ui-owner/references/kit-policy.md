# Kit Policy (QJudge Edu)

The kit in `frontend/src/shared/ui/kit` provides Edu-specific components and wrappers. Prefer installed public `@popcornt/ui` components and icons for new or migrated controls. Preserve the kit entry point on existing kit screens. Import it from `@/shared/ui/kit`, and read each component's props in its source; this file holds the rules, not an API copy.

## Components

| Need | Kit component |
| --- | --- |
| Action | `Button` (`kind` primary / secondary / ghost / danger, `size` md / sm) |
| Top bar and its actions | `FlushToolbar` with `ToolbarBrand`, `ToolbarSegment`, `ToolbarDivider`, `ToolbarSpacer` |
| Top bar of a panel, drawer or dialog | `PanelBar` with `PanelBarTitle`, `PanelBarMeta` and square `ToolbarSegment`s |
| App frame and mobile drawer | `AppShell`, `AppShellMenuButton`, `useAppShellDrawer` |
| Sidebar links, branches and loading rows | `SidebarItem`, `SidebarGroup`, `SidebarSkeleton`, `useAppShellSidebar` |
| Workbench list and docked tools | `AppShellSecondary`, `AppShellSidePanel`, `AppShellRailGroup`, `AppShellRailButton` |
| Switching classroom or exam | `Switcher` (Radix dropdown menu) |
| Confirmation | `ConfirmDialog` (Radix dialog) |
| Page and section headings | `PageHeader`, `SectionHeader` |
| List rows | `ListRow` |
| State | `StatusIndicator` (see `ui-visual-restraint.md` §7) |
| Category or named object | `Tag` (neutral marker by default, `variant="block"` for a specific object). Omit `tone`. See `ui-visual-restraint.md` §7 |
| Counts | Plain text with a unit where needed |
| Large figures and grades | `Numeral` (`ink` only for the published grade) |
| Exam lifecycle steps | `LifecycleStep` |
| Inline editing and scheduling | `InlineText`, `Calendar`, `DateTimePicker`, `DateTimeRangePicker` |
| Single choice | `RadioGroup` for visible options, `Select` for a native menu |
| Multiple choices | `Choice` with `type="checkbox"` |
| Toggle | `Switch` |
| Initial content | `SkeletonBlock`, `SkeletonLine` |
| Pending operation | `Spinner` with a localized label |
| Contextual feedback | `Notice` with a title and optional details |

Question types use `@/shared/ui/questionType`; entity icons use `@/shared/ui/avatar`.

Kit components are general-purpose. Build them from composable parts (a shell plus optional parts the screen arranges), not one component with a fixed layout. Copy, counts, icons and sizes come from the caller; a kit component holds no product text and no layout that only one screen needs. Every part accepts `className` and passes native attributes through.

Reuse the shared control through the kit. Keep Edu defaults in the wrapper, including `PageHeader` variants, exam scheduling and typed `RadioGroup` values (including `0`). Check for a shared extension before adding a local control. Test the adapter. Build local dialogs, menus and popovers on Radix primitives to preserve focus management and keyboard behaviour.

## Classroom and exam navigation

- Use `AppShell.sidebarBrand` for the classroom switcher or exam back link and clock. Align the classroom heading to the content grid with `sidebarHeaderAlign="section"`. Exams use the default toolbar alignment. Omit the product logo and the ended badge.
- Share destinations across the sidebar and drawer. Use `SidebarItem` with `current={true}` for the active page and `current="step"` for its parent. Use `SidebarSkeleton` to reserve the same row hierarchy while loading.
- Keep the `SidebarGroup` disclosure separate from its parent link. Give it a localized `toggleLabel`. Opening a branch must leave the editor and URL intact. Run the workspace save guard before navigation and restore the active branch on history changes.
- In the collapsed rail, show all children of the selected phase only. Keep the shared capsule grouping, hover area and focus ring. Avoid extra rules and left selection stripes.
- Keep drafts above panels that move to a sheet. Test both directions at 673/672px for the drawer and student tools, and 769/768px for the teacher assistant.

## Tokens

- Teacher screens use `--qj-*` from `shared/ui/kit/tokens.scss`, which `main.tsx` loads once. Dark mode follows `[data-carbon-theme="g100"]`.
- The student answering workspace (`StudentExamWorkspace`) uses the same `--qj-*` tokens.
- Spacing is `--qj-space-1` to `--qj-space-7` (4 to 48px). Radius is `--qj-radius-sm` (6px for buttons) and `--qj-radius-md` (10px for panels). Grids and list rows stay square. Top bars are `--qj-bar` (40px) plus a 1px rule. Panel, drawer and dialog bars use `PanelBar`, so they line up with the page bar.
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

Run component tests for behaviour (`*.test.tsx` next to each kit component). Look at the rendered screen in light and dark mode at the sizes the change touches. `lint-ui-primitives.js` checks state and question-type usage. Review label semantics and kit tokens separately from the Carbon gates.
