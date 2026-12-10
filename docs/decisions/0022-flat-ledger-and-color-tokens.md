# 0022. One semantic token set serves light and dark modes, and status tones always carry a word

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff work long hours across tables, case queues and forms, where decoration can compete with urgent status signals. Maintaining separate token collections for light and dark themes would also let colours and surfaces drift between modes. Mortar needs visual hierarchy from elevation and explicit semantic tones. The look of the app shell itself is [record 0031](0031-v2-soft-ledger-design-system.md).

## Decision

Mortar defines Light and Dark modes from one semantic token set (`:root` and `.dark` in `frontend/src/globals.css`, the `v2 Color` collection in `docs/DESIGN.md`). Six status tones carry state and always appear with a word, red is reserved for danger, and four role colours name a desk on the role badge and the avatar tint only. The public landing keeps its chromatic panel, and the v1 flat ledger values still serve the public pages.

## Consequences

- Status pills and stalled blockers stand out against neutral surfaces without competing brand chrome.
- Light and dark modes switch through a single CSS custom property collection without per-component overrides.
- A status colour never appears alone, and a role colour never colours a figure, pill, row or chart.

## Alternatives

| Option                                                       | Why not                                                                                             |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| The v1 flat ledger: ink-only actions, 6 px radius, no accent | Replaced for the app shell by the Soft Ledger system of record 0031, and kept for the public pages. |
| App-wide chromatic brand accents beyond the one coral        | More accents compete with status tones and make risk and stall cues harder to scan.                 |
| Separate token sets for light and dark                       | Maintaining two independent palettes lets semantic tokens diverge across appearances.               |

## References

- [`docs/DESIGN.md`](/docs/DESIGN.md): Decisions, Colour and Public Page Tokens.
- [`frontend/src/globals.css`](/frontend/src/globals.css): `@theme` primitives, `:root` and `.dark` semantic token definitions.
- [`frontend/index.html`](/frontend/index.html): before-paint theme class script to prevent FOUC.
