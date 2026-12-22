# 0035. Every line the app sets is Inter, lead lines included, only the landing uses Manrope, and no serif is loaded

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The v2 design set suggestions, notes, Mortar AI replies and lead lines in Newsreader. At 15 px Newsreader Regular was thin and the weakest text on the dark theme, and its old-style figures sat misaligned beside Inter's lining figures, so #346 moved body text to Inter and kept the serif for lead lines only. After walking the live build, the owner asked for every trace of Newsreader to go (#396): one sentence a page in a second family read as a leftover, not a voice.

## Decision

The app, FAQ and sign-in set everything in Inter, with Geist Mono for codes and IDs, and the landing alone sets its text in Manrope. A lead line (`v2/Lead`, the `v2-lead` class) is Inter Regular 19 / 27 at -1% tracking; body text is `v2/Body/M` (Inter 15 / 22). No serif is loaded or declared, and `frontend/src/__tests__/typefaces.test.ts` fails if Newsreader, a serif token or a serif class returns to the frontend.

## Consequences

- One family carries the whole interface; figures line up everywhere and app pages load one webfont fewer.
- Manrope is bundled with the landing page's own code, and the product views drawn on the landing keep Inter and Geist Mono, because they show the app.
- A lead line stands out by size alone, so it must stay one sentence and sit on its own line to read as a lead.
- The Figma file still names a `v2/Serif/Lead` style until the owner renames it; the code and this document follow `v2/Lead`.
- A new serif needs this record rewritten first; the test blocks it otherwise.

## Alternatives

| Option                                     | Why not                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Keep Newsreader for lead lines only (#346) | The owner read the remaining serif lines as leftovers and asked for them gone.                   |
| Newsreader 16 px Medium for body lines     | Reads better, but keeps the figure clash and the Title Case problem, and loads two more weights. |
| Source Serif 4 at 15 px                    | Reads best of the serifs, but adds another family, which the type rules rule out.                |
| Inter Medium for lead lines                | Competes with card titles, which are Inter Medium 17 px.                                         |
| Inter on the landing too                   | The approved landing design sets large, light headlines that carry the page in Manrope.          |

## References

- #396: the owner's request, the scan of every use and its replacement.
- #346: the earlier move of body text to Inter.
- #342: the Ask Mortar AI modal frame, whose replies are set in Inter.
- #714: the landing design set in Manrope.
- [`docs/DESIGN.md`](/docs/DESIGN.md#typeface): the type table and the lead line rule.
