# Mobile Primary Actions (QJudge)

Breakpoint: `max-width: 672px`, the same as the `AppShell` drawer.

## Pick the pattern by the screen

| Screen | Pattern | Implementation |
| --- | --- | --- |
| Edu kit screens (classroom, exam workspace) | Floating button, bottom right | `PageHeader variant="classroom"` with `actions`: on mobile its action becomes a fixed button 20px from the corner, above the safe area |
| Single-task flows still on Carbon (login, register, campus SSO, student contest dashboard, attendance scan) | Full-width bottom button row | `shared/ui/MobileActionFooter.tsx` (fixed footer and matching spacer); `MobileButtonSet.tsx` when the shell already positions the footer |

Don't add a third pattern. If a kit screen needs a bottom button row, build it as a kit component rather than reusing the Carbon `ButtonSet` footer.

## Composition

- Put only one primary action in a floating button, and one or two in a footer row.
- Build each action node once and render the same behaviour in the desktop and mobile places; hide the desktop copy when the mobile one shows.
- Use stable keys, not array indexes.
- Never put breadcrumbs, status-only content or repeated row actions in a mobile action area.
- Use text labels. An icon-only action needs an accessible name and a keyboard and focus check.
- Footer rows: Carbon `primary` for the main action, `secondary` or `ghost` for lower emphasis, `danger` for destructive submission; no tertiary. Sizing and the flush layout stay in `MobileButtonSet`, so feature styles don't add gaps.

## Known gaps

- `MobileActionFooter` has no `safe-area-inset-bottom` padding. Don't claim that it does; add the padding to the shared component when a flow needs it, not to a feature copy.
- The floating button covers the end of the list unless the scrolling content leaves bottom padding for it.

## Verification

- The mobile action appears only below the breakpoint, and the desktop copy hides.
- The last item in the list stays reachable and is not covered by the footer or floating button.
- Long localized labels don't overflow.
- Check a narrow viewport (`390×844`) and the affected interaction. Add landscape, 200% zoom, virtual keyboard or safe-area devices when the change involves them.
- No `.cds--*` overrides and no `!important`.
