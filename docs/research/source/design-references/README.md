# Design References For v2

The three public X posts the v2 Soft Ledger design system was drawn from, what Mortar took from each, and small stills for comparison. The design itself is in [DESIGN.md](/docs/DESIGN.md) and the decision in [ADR 0031](/docs/decisions/0031-v2-soft-ledger-design-system.md). Only the visuals were used; the posts' text was not.

The stills are downscaled frames kept for comparison only. The work belongs to its authors; follow each link for the original. The Figma file holds the same frames in the scrapbook on its Design System page.

Contents:

1.  [Brand Guidelines Site](#brand-guidelines-site)
1.  [Live Feature Cards](#live-feature-cards)
1.  [Pastel Dashboard](#pastel-dashboard)

## Brand Guidelines Site

[@byDaniel_Axion](https://x.com/i/status/2129753172373619194), posted 7 Dec 2026, a 48 second video of a brand guidelines website.

| Taken                                                                                                                    | Where in Mortar                        |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| Plain cool grey canvas with rounded white panels; a separate sidebar panel and content panel                             | Fixed Sidebar shell and Content shell  |
| A hero image at the top of every page: one soft-focus object on a plain colour field, a small halftone dot patch over it | `v2/Hero Card` and the hero image sets |
| Big, tightly spaced light title, a small numeral, a meta line, a few stats in lower case                                 | Hero Card content                      |
| Section header in two columns: a big title left, two lines of explanation right                                          | Section headers on every page          |
| Graphite and coral palette                                                                                               | `text/primary`, `bg/accent`            |

![The guidelines site cover](axion-brand-site-cover.jpg)

![A section header in two columns](axion-brand-site-section-header.jpg)

![The construction chapter](axion-brand-site-construction.jpg)

![The playground chapter](axion-brand-site-playground.jpg)

![The in-use chapter](axion-brand-site-in-use.jpg)

## Live Feature Cards

[@patelarya\_](https://x.com/i/status/2129388416681074944), posted 6 Dec 2026, an 11 second video of numbered feature cards with live line art.

| Taken                                                      | Where in Mortar                    |
| ---------------------------------------------------------- | ---------------------------------- |
| Three card tones: signal red, paper and ink                | `v2/Feature Card`, `card/*` tokens |
| A light numeral label and a serif line of explanation      | `v2/Numeral`, `v2/Serif/Body`      |
| Line art drawn on the card, moving slowly with the pointer | Empty states and explanation cards |

![Feature cards, first frame](patelarya-feature-cards-1.jpg)

![Feature cards, later frame](patelarya-feature-cards-2.jpg)

## Pastel Dashboard

[@augustasdesign](https://x.com/i/status/2129819706949288439), posted 7 Dec 2026, a dashboard image.

| Taken                                                                         | Where in Mortar                                 |
| ----------------------------------------------------------------------------- | ----------------------------------------------- |
| A bento of white widget cards with soft shadows                               | The Overview bento, `v2/Widget Card`            |
| A KPI strip with large light figures                                          | `v2/KPI Strip`                                  |
| One warm tinted card for the suggested action                                 | `v2/Suggestion Card`, Warm widgets              |
| 3D virtual head avatars for staff                                             | `v2/Avatar Photo`, generated for the five staff |
| Lavender as the data and selection colour, an ink pill for the primary action | `data/lavender`, `bg/tint-lavender`, Primary    |

![The pastel dashboard](augustasdesign-pastel-dashboard.jpg)
