# 0023. The UI pairs Geist and Geist Mono with working-day table density, restyled Radix controls and Lucide icons

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Mortar renders dense tables of unit codes, MYR amounts, dates and actions across desktop and mobile screens. Native browser `<select>`, date inputs, scrollbars and `alert`/`confirm` dialogs vary across operating systems and break visual consistency, while mixing multiple icon sets or loose list spacing wastes screen space.

## Decision

The UI loads two webfonts in `frontend/index.html` with `font-display: swap` (`Geist` for UI prose and `Geist Mono` for unit codes and booking identifiers), enforces 36 px controls, 44 px table rows and 14 px body text, replaces native form and overlay controls with restyled Radix and shadcn primitives under `frontend/src/components/ui/` (`frontend/components.json`), and standardizes interface glyphs on `lucide-react` (16 px, stroke 2, 20 px in empty states and drop zones).

## Consequences

- Unit codes, booking ids and tabular numerals align cleanly across lists and figures without loading a third typeface.
- Every select, menu, popover, date picker, tooltip, checkbox and dialog renders consistently in Light and Dark modes.
- Native browser `alert`, `confirm` and `prompt` dialogs stay prohibited across the application.
- Adding a new UI primitive or icon requires matching `frontend/components.json` and the approved glyph list in `docs/DESIGN.md`.

## Alternatives

| Option                                    | Why not                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Native browser selects, menus and dialogs | OS-native controls ignore Mortar's token system, dark mode and consistent keyboard handling.      |
| Looser marketing-page list density        | Spacious card padding pushes actionable bookings off screen during daily queue work.              |
| Add a third serif or display typeface     | Geist and Geist Mono cover prose, tabular figures and monospace identifiers without extra weight. |

## References

- [`docs/DESIGN.md`](/docs/DESIGN.md): Decisions, Typeface, Icons, Native Controls and Screen Density.
- [`frontend/index.html`](/frontend/index.html): Geist and Geist Mono webfont links.
- [`frontend/components.json`](/frontend/components.json): shadcn/ui configuration (`new-york`, neutral CSS variables).
- [`frontend/package.json`](/frontend/package.json): Radix UI and `lucide-react` dependencies.
