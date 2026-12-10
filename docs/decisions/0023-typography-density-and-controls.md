# 0023. The UI replaces native controls with restyled Radix primitives and standardizes on Lucide icons

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar renders dense tables of unit codes, MYR amounts, dates and actions across desktop and mobile screens. Native browser `<select>`, date inputs, scrollbars and `alert`/`confirm` dialogs vary across operating systems and break visual consistency, while mixing multiple icon sets or loose list spacing wastes screen space. The typefaces of the app shell are set by [record 0031](0031-v2-soft-ledger-design-system.md).

## Decision

The UI replaces native form and overlay controls with restyled Radix and shadcn primitives under `frontend/src/components/ui/` (`frontend/components.json`), keeps controls at 36 px and table rows at 48 px, sets figures in tabular numerals, and standardizes interface glyphs on `lucide-react` (20 px frame, stroke 2). Webfonts load with `font-display: swap`, and the public pages keep Geist and Geist Mono.

## Consequences

- Unit codes, booking ids and tabular numerals align cleanly across lists and figures.
- Every select, menu, popover, date picker, tooltip, checkbox and dialog renders consistently in Light and Dark modes.
- Native browser `alert`, `confirm` and `prompt` dialogs stay prohibited across the application.
- Adding a new UI primitive requires matching `frontend/components.json`.

## Alternatives

| Option                                     | Why not                                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Native browser selects, menus and dialogs  | OS-native controls ignore Mortar's token system, dark mode and consistent keyboard handling.             |
| Looser marketing-page list density         | Spacious card padding pushes actionable bookings off screen during daily queue work.                     |
| Geist and Geist Mono only, 44 px rows (v1) | Replaced for the app shell by Inter, Newsreader and Geist Mono in record 0031; the public pages keep it. |

## References

- [`docs/DESIGN.md`](/docs/DESIGN.md): Decisions, Typeface, Icons and Native Controls.
- [`frontend/index.html`](/frontend/index.html): webfont links.
- [`frontend/components.json`](/frontend/components.json): shadcn/ui configuration (`new-york`, neutral CSS variables).
- [`frontend/package.json`](/frontend/package.json): Radix UI and `lucide-react` dependencies.
