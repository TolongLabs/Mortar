# 0031. The app shell uses the v2 Soft Ledger design system

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The v1 ledger was flat, ink-only and Geist-only, and the finals revamp plan first read it as a subtractive pass: remove, merge and demote on the existing components. The owner approved a fuller design in Figma instead, one that gives each page identity through imagery, fixes the window so only content scrolls, and turns Today into a bento that never scrolls. Staff still work long hours in dense tables, so the new look must keep status tones, words and table density readable.

## Decision

The app shell moves to the v2 Soft Ledger system in `docs/DESIGN.md`: Inter for the interface, Newsreader for one-line explanations and Mortar AI's voice, Geist Mono for unit codes and booking IDs, and coral `#FD754D` as the single accent. Two opaque porcelain shells (sidebar and content) sit on a plain canvas, every page opens with a Hero Card holding its own image, the window is fixed and only the content shell scrolls, and Overview (renamed from Today) is a bento that never scrolls. Glass is only for floating controls, and modals and menus sit on dim and blur scrims. The public landing, FAQ and sign-in keep their own values.

## Consequences

- Each page has an identity from its hero image, while status still arrives as a tone with a word.
- A fixed window means no page scrolls sideways or as a whole, so every screen is checked at 1440 x 900 and 1280 x 720.
- The build reuses the existing components and table pattern and restyles them through the new tokens, with no new UI dependency (framer-motion is already installed).
- Three font families, hero images in two sets, and a second token collection add weight that v1 did not carry.
- The Overview bento hides its lowest-priority widget on short windows instead of scrolling.

## Alternatives

| Option                                                              | Why not                                                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Keep the v1 flat ledger and only subtract (the earlier finals plan) | Removing parts leaves no page identity and no fixed-window layout, which the approved design asks for.             |
| Full glassmorphism                                                  | Translucent cards lower contrast and compete with status tones in dense rows, so glass stays on floating controls. |
| Fully flat, no shadows or imagery                                   | Pages look alike and cards lose their lift off the shell, which was the v1 weakness the revamp removes.            |
| Flat ledger with ink only, Geist only and 6 px radius (v1)          | Replaced by this record; the public pages still use it.                                                            |

## References

- #252: the Figma revamp, with the approved screens on the Website v2 page.
- #253, #254, #255, #256 and #257: the shell, Overview, Case, Forecast and remaining screens that build it.
- [Mortar Design System in Figma](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5): tokens, components and every screen.
- [`docs/DESIGN.md`](/docs/DESIGN.md): the written spec.
- [`.claude/specs/finals-track-a.md`](/.claude/specs/finals-track-a.md): the revamp briefs.
