# 0031. The app shell uses the v2 Soft Ledger design system

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff spend long hours in dense tables, so status tones, words and row density need to stay readable. Each desk needs a distinct identity and an Overview that fits the window.

## Decision

The app shell uses the v2 Soft Ledger system in `docs/DESIGN.md`, with Inter for interface text and Mortar AI's voice, Geist Mono for codes and IDs, and coral `#FD754D` as the single accent. Two opaque shells sit on a plain canvas, every desk opens with an illustrated Hero Card, only the content shell scrolls, and the Overview bento fits its pane. Glass is reserved for floating controls, and the landing, FAQ and sign-in share the Soft Ledger tokens and typefaces under [record 0036](0036-public-pages-gsap-scroll-story.md).

## Consequences

- Each page has an identity from its hero image, while status still arrives as a tone with a word.
- The app window stays fixed, so desk screens are checked at 1440 x 900 and 1280 x 720.
- Restyled primitives and a shared table pattern keep controls and rows consistent. App motion uses framer-motion.
- The two webfont families and the themed hero imagery add download weight.
- The Overview bento hides its lowest-priority widget on short windows.

## Alternatives

| Option                                         | Why Not                                                                           |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| Subtractive Pass On A Flat Ledger              | Removing elements alone leaves page identity and window layout unaddressed.       |
| Full Glassmorphism                             | Translucent cards lower contrast and compete with status tones in dense rows.     |
| Flat Ink Surfaces, Geist Sans And 6 px Corners | Shared typography, hero images and elevated cards give desks a clearer hierarchy. |

## References

- #252: the Figma revamp, with the approved screens on the Website v2 page.
- #253, #254, #255, #256 and #257 cover the shell, Overview, Case, Forecast and other desk screens.
- #437 covers the public routes.
- [Mortar Design System in Figma](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5): tokens, components and every screen.
- [`docs/DESIGN.md`](/docs/DESIGN.md): the written spec.
- [`.claude/specs/finals-track-a.md`](/.claude/specs/finals-track-a.md): the revamp briefs.
