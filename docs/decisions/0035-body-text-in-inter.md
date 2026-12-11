# 0035. What Mortar says at 15 px is set in Inter, and Newsreader is kept for lead lines

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The v2 design set suggestions, notes and Mortar AI replies in Newsreader at 15 / 22. At that size Newsreader Regular is thin, and in secondary text on the dark theme it was the weakest text on the page. Its old-style figures sat beside Inter's lining figures in the same card and looked misaligned. Two suggestion strings were Title Case phrases in the serif, which the type rules forbid. The Ask Mortar AI replies were already in Inter in code and in the approved modal frame, so the design and the code disagreed.

## Decision

Every 15 px use of the serif moves to `v2/Body/M` (Inter 15 / 22), through the `v2-body` class in `frontend/src/globals.css`. Newsreader stays only for `v2/Serif/Lead` (19 / 27, the `v2-lead` class): one-line lead sentences and the Mortar AI greeting. Inter Medium marks the one phrase that carries a line's meaning, chosen per string, never a lone figure or ID.

## Consequences

- One class moves every body line together; a later size or tracking change is one edit.
- Figures in a note line up with the figures beside them, and suggestions read at full weight on the dark theme.
- The app has less of the serif voice: it now marks lead lines only, not everything Mortar says.
- A new body line uses `v2-body`, not `font-v2-serif` with a size; a 15 px serif line is now a mistake.

## Alternatives

| Option                                 | Why not                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Newsreader 16 px Medium for body lines | Reads better, but keeps the figure clash and the Title Case problem, and loads two more weights. |
| Source Serif 4 at 15 px                | Reads best of the serifs, but adds a fourth family, which the type rules rule out.               |
| Keep Newsreader 15 / 22                | The weak contrast on dark and the figure clash stay.                                             |

## References

- #346: the owner's report, orchestrator C's inventory and option sheets, and the lead's pick of option C.
- #342: the Ask Mortar AI modal frame, whose replies are set in Inter.
- [`docs/DESIGN.md`](/docs/DESIGN.md#typeface): the type table and the "Serif is a lead line" rule.
