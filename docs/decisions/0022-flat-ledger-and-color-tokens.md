# 0022. The interface uses a flat ledger system where ink carries actions and one token set serves light and dark modes

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff work long hours across tables, case queues and forms, where decorative gradients, coloured card borders or bright brand accents compete with urgent status signals. Maintaining separate token collections for light and dark themes would also let colours and surfaces drift between modes. Mortar needs visual hierarchy driven by elevation, monochrome ink actions and explicit semantic tones.

## Decision

Mortar uses a flat ledger visual system in `frontend/src/globals.css` and `docs/DESIGN.md`: white or dark-ink grounds, cards separated by `--shadow-card` and `--card-border` (6 px radius), ink (`--primary`) carrying actions everywhere, six desaturated status tones reserved for state with labels, four desk colours restricted to role labels and avatars, and one semantic token set defining both Light and Dark modes (`:root` and `.dark`). Exceptions are scoped strictly to the public landing's chromatic panel, the two translucent floating selection islands, modal scrims, the Building 3D view and the Booking Journey ink illustrations.

## Consequences

- Status pills and stalled blockers stand out immediately against neutral surfaces without competing brand chrome.
- Light and dark modes switch through a single CSS custom property collection without per-component overrides.
- Decorative gradients, coloured card edge strips and tinted page bands stay banned across all operational desks.

## Alternatives

| Option                                 | Why not                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| App-wide chromatic brand accent        | A bright accent everywhere competes with status tones and makes risk and stall cues harder to scan. |
| Frosted glass and gradient cards       | Decorative SaaS surfaces lower contrast and distract from dense operational rows and deadlines.     |
| Separate token sets for light and dark | Maintaining two independent palettes lets semantic tokens diverge across appearances.               |

## References

- [`docs/DESIGN.md`](/docs/DESIGN.md): Decisions, Colour and Spacing, Radius And Elevation.
- [`frontend/src/globals.css`](/frontend/src/globals.css): `@theme` primitives, `:root` and `.dark` semantic token definitions.
- [`frontend/index.html`](/frontend/index.html): before-paint theme class script to prevent FOUC.
