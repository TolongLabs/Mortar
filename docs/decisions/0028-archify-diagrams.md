# 0028. Diagrams are Archify sources rendered to light and dark SVG pairs with the tokens of `docs/DESIGN.md`

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Technical and README documentation needs architecture and flow diagrams that stay readable on mobile screens, adapt cleanly to GitHub's light and dark themes, and match Mortar's monochrome ledger design system. Hand-edited SVG files drift from the code and design tokens over time, while plain ASCII diagrams wrap badly on narrow viewports and Mermaid diagrams cannot match `docs/DESIGN.md` typography and colour tokens.

## Decision

Diagrams are authored as Archify sources and rendered into paired light and dark SVGs using the colour and typeface tokens of `docs/DESIGN.md` (`scripts/diagrams/render.mjs`, `docs/assets/diagrams/`). Markdown pages embed each pair with `<picture>` and `<source media="(prefers-color-scheme: dark)">` so GitHub switches theme automatically, as `README.md` already does for `docs/assets/diagrams/system-overview-light.svg` and `docs/assets/diagrams/system-overview-dark.svg`.

## Consequences

- Every architecture and flow diagram matches Mortar's Geist typography and light/dark surface tokens.
- SVG output scales cleanly across desktop and phone screens without line-wrapping distortion.
- Updating a diagram means editing its Archify source and re-rendering the light and dark pair rather than hand-patching SVG paths.

## Alternatives

| Option         | Why not                                                                            |
| -------------- | ---------------------------------------------------------------------------------- |
| Hand-kept SVG  | Manually drawn SVG files drift from the codebase and design tokens over time.      |
| ASCII drawings | Fixed-width text diagrams break and become unreadable on narrow phone screens.     |
| Mermaid        | Mermaid's renderer cannot follow Mortar's `docs/DESIGN.md` colour and font tokens. |

## References

- #195: repository diagram pipeline decision.
- [`docs/DESIGN.md`](/docs/DESIGN.md): colour, typeface and surface tokens for diagrams.
- [`docs/README.md`](/docs/README.md): reference to `docs/assets/diagrams/README.md`.
- [`README.md`](/README.md): `<picture>` embedding of `docs/assets/diagrams/system-overview-light.svg` and `docs/assets/diagrams/system-overview-dark.svg`.
