# Carbon Policy (QJudge)

Applies to screens that still use Carbon React, and to a Carbon component used inside a kit screen. Edu screens built on `shared/ui/kit` follow `kit-policy.md`; Carbon is being removed screen by screen, so don't add Carbon where a kit or installed `@popcornt/ui` component or icon fits. Keep migrated controls on the shared API.

## Version evidence

Use `frontend/package-lock.json` for the installed version, then inspect that version's types/source or matching official documentation. MCP examples may target another release; compare them with the installed API. Historical query dates are not a compatibility guarantee.

## Public API boundary

- Use Carbon components, documented props, theme tokens, layout tokens, and app-owned wrapper classes first.
- Never select, emit, test against, or style `.cds--*` / `.bx--*` internal class names in production code.
- Never use `!important`; repair ownership, composition, or specificity.
- Do not copy Carbon DOM structure into app components. Internal markup can change between releases.
- A compatibility exception needs a named app-owned boundary, a reason, an owner, and a removal condition. It must not become a generic override file.

## Theme and tokens

- Keep app-level `<Theme theme="white|g10|g90|g100">` and `data-carbon-theme` aligned.
- Use Carbon color, spacing, typography, layer, border, and focus tokens. Do not add a fallback to `var(--cds-*)`: the active Carbon zone class is on `<html>`, so every emitted token is defined everywhere, and a fallback only hides a misspelled or retired token (for example the v10 `--cds-ui-02`).
- Carbon React does **not** emit `--cds-spacing-*` runtime custom properties. A fallback does not make this pattern acceptable: it hides a missing token contract and diverges from the Sass API used by Carbon React.
- Type tokens such as `--cds-heading-05-font-size` or `--cds-code-01-font-family` are not emitted either, so the declaration is dropped. Use `@use "@carbon/type";` with `@include type.type-style("<token>");`, or the canonical value when only one property is needed.
- Hard-coded colors are limited to media overlays, syntax highlighting, editors, charts, and imported brand artwork; document why a semantic Carbon token cannot represent the value.
- Preserve Carbon focus, hover, active, disabled, and high-contrast states. Do not paint over them with custom skins.

### Spacing token contract

React SCSS must import Carbon's Sass layout module and reference its public spacing tokens:

```scss
@use "@carbon/layout";

.card {
  padding: layout.$spacing-05;
  gap: layout.$spacing-03;
}
```

Do not write `var(--cds-spacing-05)`, with or without a fallback. When the variable is undefined, the browser drops the declaration; this commonly appears as cards, side panels, and dashboard grids losing all padding or gap at once. Plain `.css` files cannot consume Sass tokens, so use the canonical rem value or migrate the file to SCSS.

If several unrelated surfaces suddenly lose spacing, search globally before patching component selectors:

```bash
rg -n 'var\(--cds-spacing-' frontend/src --glob '*.scss' --glob '*.css'
node .codex/skills/qjudge-quality-gates-owner/scripts/fix-carbon-spacing-tokens.js --root frontend/src
```

## Component decisions

| Need | Carbon choice | Required review |
| --- | --- | --- |
| Action | `Button`; `IconButton` or `Button hasIconOnly` for icon-only actions | Icon-only actions need `label`, `iconDescription`, or equivalent accessible name. Button labels use concise sentence case and hierarchy follows primary/secondary/ghost/danger intent. |
| Text/form input | `TextInput`, `TextArea`, `NumberInput`, `Checkbox`, `Toggle`, `RadioButton` | Give controls a stable `id` and programmatic label. Associate helper/error text. Use read-only when users must still perceive the value; disabled controls are not focusable. |
| Single submitted choice | `Select` | Use inside a form when one value is submitted. Provide `id` and `labelText`. |
| Filter, sort, or action choice | `Dropdown`, `ComboBox`, `MultiSelect` | Provide `id` plus `titleText` or an equivalent label. `Dropdown` is not a drop-in replacement for form `Select`. |
| Dialog | `Modal` | Provide concise `modalHeading` or an equivalent accessible label, predictable initial focus, close behavior, and focus return. Avoid stacking dialogs when an in-modal step can work. |
| Notice | `InlineNotification`, `ToastNotification`, or `ActionableNotification` | Inline is contextual task-flow state; toast is transient global feedback; actionable is only for an interactive recovery path. QJudge operation success/failure normally goes through `useToast`. Row and step states are not notices: use kit `StatusIndicator` (`ui-visual-restraint.md` §7). |
| Loading | `Loading`, `InlineLoading`, skeleton variants | Localize `description`/`iconDescription`; use `InlineLoading` next to an in-progress action and a skeleton for initial content loading. Keep `aria-live` proportional to urgency. |
| Tabular data | `DataTable` with Carbon table subcomponents | Preserve `TableContainer`, header/row prop helpers, toolbar semantics, and an `aria-label` or visible title. Do not restyle internal table selectors. |
| Page layout | `Grid` and `Column` | Follow the Carbon 2x Grid, responsive column spans, and token spacing before custom fixed gutters. |
| Clickable surface | `ClickableTile`, `Button`, or semantic link | A custom `div`/`span` click target must supply role, tab stop, keyboard activation, visible focus, and accessible name. Prefer the native/Carbon element. |

## Raw HTML exceptions

- `shared/copilot` cannot import Carbon because of its package boundary. Native controls there are an architectural exception, not a waiver from HTML accessibility.
- Hidden file inputs, Monaco/editor surfaces, canvas/media controls, and third-party widgets may require native elements.
- Each exception still needs a programmatic label, keyboard behavior, visible focus where applicable, and a documented reason during review.

## Nested Modal focus trap

When a portal rendered from an outer `Modal` opens another focusable floating surface, use `selectorsFloatingMenus` with an **app-owned selector** applied to that child surface. Never pass `.cds--modal`.

```tsx
<Modal selectorsFloatingMenus={[".qjudge-child-dialog"]} {...outerProps}>
  {children}
</Modal>

<Modal className="qjudge-child-dialog" {...childProps} />
```

Verify that the selector matches the actual child portal root, that Tab stays in the active dialog, Escape closes only the intended layer, and focus returns to the opener. Prefer one modal with internal steps when practical.

## Fixed shell focus and scroll

Carbon controls may focus themselves after pointer interaction, which can cause browser scrolling. A full-screen fixed shell must lock body scrolling while mounted, and every flex/grid node above the intended scroll owner must be shrinkable.

```scss
.panelRoot {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}
```

Use the overflow playbook for full-height and split-pane layouts; do not patch Carbon internals to hide the symptom.

## Verification

```bash
node .codex/skills/qjudge-quality-gates-owner/scripts/audit-carbon-practices.js --root frontend/src
bash .codex/skills/qjudge-quality-gates-owner/scripts/check-carbon-style.sh --staged
```

Choose verification for the change: interaction tests for behavior, typecheck for TypeScript changes, rendered checks for layout/theme changes. Use Storybook when isolation helps; documentation-only edits do not require rebuilding the app or checking every viewport.
