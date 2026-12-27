# Design: Mortar

Soft Ledger is Mortar's v2 design system for the app and public pages. This specification defines their typography, colour, layout, motion and components. Engineering conventions live in [AGENTS.md](/AGENTS.md) and [the agent notes](/docs/agents/notes.md).

The [Mortar Design System](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5) in Figma (public, view only) and this document use the same token and component names, so a design and its build compare line by line. The Design System page holds the tokens and components (sections `v2 · 01` to `v2 · 09`). The Website v2 page holds the approved app screens for every role and state. The Website page holds the current build and the Ask Mortar AI modal. The app shell decision is in [ADR 0031](/docs/decisions/0031-v2-soft-ledger-design-system.md). The public pages and landing motion decision is in [ADR 0036](/docs/decisions/0036-public-pages-gsap-scroll-story.md).

Contents:

1.  [Decisions](#decisions)
1.  [Typeface](#typeface)
    1.  [Text Case](#text-case)
1.  [Colour](#colour)
    1.  [Surface And Text Tokens](#surface-and-text-tokens)
    1.  [Status Tones](#status-tones)
    1.  [Role Colours](#role-colours)
    1.  [Print Cards](#print-cards)
    1.  [Glass And Overlay Tokens](#glass-and-overlay-tokens)
1.  [Spacing](#spacing)
1.  [Radius](#radius)
1.  [Size And Elevation](#size-and-elevation)
    1.  [Effects](#effects)
    1.  [Materials](#materials)
1.  [Imagery](#imagery)
    1.  [Hero Images](#hero-images)
    1.  [Landing Images](#landing-images)
    1.  [Avatars And Mascot](#avatars-and-mascot)
1.  [Icons](#icons)
1.  [Motion](#motion)
    1.  [Durations And Easing](#durations-and-easing)
    1.  [Component Patterns](#component-patterns)
    1.  [Sidebar Motion](#sidebar-motion)
    1.  [Public Page Motion](#public-page-motion)
    1.  [Motion Rules](#motion-rules)
1.  [Status Language](#status-language)
1.  [Plain Language](#plain-language)
1.  [Data Formats](#data-formats)
1.  [Native Controls](#native-controls)
1.  [Components](#components)
    1.  [Actions And Inputs](#actions-and-inputs)
    1.  [Data Display](#data-display)
        1.  [Stage Tracker](#stage-tracker)
    1.  [Suggestion Card](#suggestion-card)
    1.  [Tables And Selection](#tables-and-selection)
    1.  [Menus And Overlays](#menus-and-overlays)
    1.  [Overlay Scrims](#overlay-scrims)
    1.  [Ask Mortar AI](#ask-mortar-ai)
1.  [Mortar AI Page](#mortar-ai-page)
1.  [App Shell](#app-shell)
    1.  [Window And Shells](#window-and-shells)
    1.  [Hero Card](#hero-card)
    1.  [Content Grid](#content-grid)
    1.  [Overview](#overview)
    1.  [Navigation](#navigation)
    1.  [Sidebar](#sidebar)
    1.  [Profile Menu](#profile-menu)
    1.  [Add Menu](#add-menu)
1.  [Pages](#pages)
    1.  [Page Rules](#page-rules)
    1.  [Sales Chart](#sales-chart)
        1.  [Building View](#building-view)
    1.  [Upload Document](#upload-document)
    1.  [Add Bookings](#add-bookings)
    1.  [Case](#case)
    1.  [Forecast](#forecast)
    1.  [What Works](#what-works)
    1.  [Other Pages](#other-pages)
    1.  [Page States](#page-states)
1.  [Public Pages](#public-pages)
    1.  [Landing](#landing)
    1.  [Footer](#footer)
    1.  [Sign-In](#sign-in)
    1.  [FAQ](#faq)
1.  [Acceptance](#acceptance)
1.  [Do And Do Not](#do-and-do-not)
    1.  [Do](#do)
    1.  [Do Not](#do-not)
1.  [See Also](#see-also)

## Decisions

| Question        | Decision                                                                                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look            | Soft Ledger: calm neutral greys, near-borderless white cards with whisper shadows, big tight light-weight titles and figures, and colour that comes mainly from each page's hero image.                                                             |
| Accent          | Coral `#FD754D` marks the Accent button, active nav icon, and selected bars. The landing also uses it for whole sections. Lavender marks Mortar AI and selection. Ink carries Primary. Red stays for danger.                                        |
| Type            | Inter for the interface, for what Mortar AI says and for one-line lead sentences, Geist Mono for unit codes and booking IDs. Manrope on the landing only. No serif.                                                                                 |
| Materials       | A plain canvas. Two opaque porcelain shells (sidebar and content) with `radius/xl`. Opaque white cards with `v2/Shadow/Card` and no outline. Glass only for things that float over content. Menus, dialogs and the Ask Mortar AI modal stay opaque. |
| Window          | Only the content shell scrolls in the app. The landing and FAQ scroll in document flow.                                                                                                                                                             |
| Pages           | Desk pages open with a Hero Card. Mortar AI is every role's home. Overview fits its bento to the window.                                                                                                                                            |
| Overlays        | Modals dim 35% and blur 6 px. The Add menu, profile menu and Notifications dim 8% and blur 10 px, like an iOS long-press menu, and leave the button that opened them sharp. Other popovers have no scrim.                                           |
| Native controls | None. Select, date picker, menu, tooltip, file drop, checkbox and scrollbar are Mortar components (Radix/shadcn restyled). No alert, confirm or prompt.                                                                                             |
| Modes           | Light and dark from one token set (the `v2 Color` collection has Light and Dark modes).                                                                                                                                                             |
| Icons           | Lucide (`lucide-react`), 20 px frame, stroke 2 at 24, coloured like adjacent text.                                                                                                                                                                  |
| Motion          | Short and interruptible across the app. The landing adds a GSAP and Lenis scroll story. Reduced motion shows the public pages' final states immediately.                                                                                            |
| Public Pages    | FAQ and sign-in use Soft Ledger tokens and Inter. The landing has its own fixed palette and Manrope, and loads GSAP, SplitText and Lenis.                                                                                                           |

Hero image scrims provide the app and public pages' gradients. Tokens kept in Figma but unused by screens: `bg/canvas-start` and `bg/canvas-end` (equal to `bg/canvas`), `glass/panel`, `glass/sidebar`, `v2/Glass/Panel`, `v2/Grain/Canvas` and `v2/Canvas/Light`. Components not used by screens: `v2/Scrim (DEPRECATED)`, `v2/Page Header (DEPRECATED)`, `v2/Ask Mortar AI Panel (DEPRECATED)`, `v2/Nav Item` (replaced by `v2/Nav Link`), `v2/Project Switcher` and `v2/Demo Clock Card`. Build none of them.

## Typeface

The app, FAQ and sign-in use two families, loaded as webfonts with `font-display: swap`: Inter for the interface, for what Mortar AI says, and for one-line lead sentences and the Ask Mortar AI greeting, and Geist Mono for unit codes, booking IDs and tabular data. `--font-body` and `--font-heading` point to Inter there. The landing sets its text in Manrope, bundled with its page (`@fontsource-variable/manrope`); the product views drawn on its cards keep Inter and Geist Mono, because they show the app.

| Style            | Family And Weight  | Size / Line | Tracking | Use                                        |
| ---------------- | ------------------ | ----------- | -------- | ------------------------------------------ |
| v2/Display/Cover | Inter Regular      | 96 / 100    | -5%      | Cover and brand moments                    |
| v2/Display/Hero  | Inter Regular      | 64 / 72     | -5%      | Hero Card title (Tall)                     |
| v2/Display/Page  | Inter Regular      | 34 / 40     | -4%      | Page and header-row titles                 |
| v2/Figure/L      | Inter Regular      | 40 / 44     | -4%      | Large figures                              |
| v2/Figure/M      | Inter Regular      | 30 / 34     | -4%      | KPI and widget figures                     |
| v2/Title/Card    | Inter Medium       | 17 / 24     | -1%      | Card titles                                |
| v2/Brand         | Inter Bold         | 17 / 22     | -1%      | The wordmark `Mortar`                      |
| v2/Body/M        | Inter Regular      | 15 / 22     | -0.5%    | Body text, suggestions                     |
| v2/Body/S        | Inter Regular      | 13 / 18     | 0        | Secondary text, table cells, helper text   |
| v2/Label/M       | Inter Medium       | 14 / 20     | -0.5%    | Buttons, nav links, tabs                   |
| v2/Label/S       | Inter Medium       | 12 / 16     | 0        | Status pills, field labels                 |
| v2/Caption       | Inter Regular      | 12 / 16     | 0        | Captions                                   |
| v2/Numeral       | Inter Light        | 15 / 20     | 0        | The page numeral on a Hero Card            |
| v2/Lead          | Inter Regular      | 19 / 27     | -1%      | One-line explanations, the modal greeting  |
| v2/Mono/Data     | Geist Mono Medium  | 13 / 18     | 0        | Unit codes, booking IDs, reference numbers |
| v2/Mono/Small    | Geist Mono Regular | 12 / 16     | 0        | Chips, context lines, small data           |

Rules that are not obvious from the table:

- **Tabular figures:** Figures, money amounts and booking age counters use tabular numerals (`font-variant-numeric: tabular-nums`).
- **Landing display:** headlines are Manrope Regular at about -0.04em. From 900 px every size is a share of the 1440 px frame, so the page keeps its proportions up to a large monitor. Below 900 px body text keeps its pixel size and only headlines follow the screen: 48 px for the claim, 44 px for section headlines and 58 px for From Booked To Signed and FAQ at 390 px wide.
- **A lead line is larger, not another family:** `v2/Lead` (the `v2-lead` class) sets a one-line lead sentence and the Ask Mortar AI greeting in Inter at 19 / 27. Suggestions and notes at 15 px are `v2/Body/M`; a Mortar AI answer is 16 / 26. No serif is loaded or declared; `frontend/src/__tests__/typefaces.test.ts` fails if one returns.
- **Three weights:** Regular (400) is for reading and figures. Medium (500) is for titles, row names, field labels, table headings and one key phrase. Bold (700) is for the wordmark alone. `bun run check` stops a heavier weight anywhere else in the app; the landing page keeps its own type.
- **Bold by meaning:** In a suggestion or note, Inter Medium may mark the one phrase that carries the meaning (the status or the action, such as "Buyer Withdrawing" or "ask for the missing document"). Never bold a lone figure or ID, and leave the line plain when no phrase is key.

### Text Case

Headings, subheadings, lead lines under titles, empty-state text, card titles, button labels, form labels, menu items and footer labels are Title Case, capitalising every word including short ones (A, And, To, The); acronyms (SPA, RM, FAQ) stay in capitals; data values, placeholders, aria-labels and full-sentence toasts or tooltips keep their own case.

One carve-out applies to lead lines. A lead line written as a complete sentence is set in sentence case and ends with a full stop; Title Case still applies to a lead line that is a phrase. The landing's lead line is the example: "Mortar names what is stuck on every booking, and who moves next." The same reading governs card body copy, which is prose rather than a label: the card title above it stays Title Case. Mortar AI's replies and the one-line explanations in `v2/Lead` are sentences, so they take sentence case and a full stop.

## Colour

Components consume semantic tokens from the `v2 Color` collection (Light and Dark modes) and never write raw hex values. Token names below are the Figma names, used verbatim. A bound Figma paint ignores paint opacity, so any alpha lives in the token itself.

### Surface And Text Tokens

| Token                 | Light       | Dark        | Role                                                            |
| --------------------- | ----------- | ----------- | --------------------------------------------------------------- |
| `bg/canvas`           | `#EAEAEC`   | `#0C0C0E`   | The plain ground behind both shells                             |
| `bg/shell`            | `#F3F3F5`   | `#141416`   | The content shell                                               |
| `bg/sidebar`          | `#F7F7F8`   | `#18181B`   | The sidebar shell                                               |
| `bg/surface`          | `#FFFFFF`   | `#1E1E22`   | Cards                                                           |
| `bg/surface-muted`    | `#F4F4F6`   | `#232327`   | Muted wells and table headers                                   |
| `bg/hover`            | `#EDEDF0`   | `#2A2A2F`   | Hover and skeleton fill                                         |
| `bg/nav-active`       | `#FFFFFF`   | `#2A2A2F`   | The active Nav Link pill                                        |
| `bg/tint-warm`        | `#FDEDE6`   | `#2B1E19`   | Warm Widget Card, Warm Stat Card                                |
| `bg/tint-lavender`    | `#EBE8F9`   | `#22202E`   | Suggestion Card, a Mortar AI proposal that waits, selected rows |
| `bg/tint-rose`        | `#F6ECEA`   | `#2A2022`   | Rose tint                                                       |
| `bg/primary`          | `#1B1A1F`   | `#F4F4F5`   | Primary button                                                  |
| `bg/primary-hover`    | `#2E2D33`   | `#FFFFFF`   | Primary hover                                                   |
| `bg/accent`           | `#FD754D`   | `#FD754D`   | Accent button, active nav icon, selected bars                   |
| `bg/accent-hover`     | `#EF5F35`   | `#FE8A67`   | Accent hover                                                    |
| `bg/inverse`          | `#1B1A1F`   | `#F4F4F5`   | Tooltip fill                                                    |
| `bg/scrim`            | `#000000`   | `#000000`   | Scrim base colour                                               |
| `text/primary`        | `#1B1A1F`   | `#F4F4F5`   | Default text                                                    |
| `text/secondary`      | `#47464D`   | `#C4C4CA`   | Secondary text                                                  |
| `text/muted`          | `#7A7980`   | `#8E8D94`   | Muted text and placeholders                                     |
| `text/on-primary`     | `#FFFFFF`   | `#1B1A1F`   | Text on Primary                                                 |
| `text/on-accent`      | `#FFFFFF`   | `#FFFFFF`   | Text on Accent                                                  |
| `text/accent`         | `#C2461F`   | `#FE9A7C`   | Coral used as text                                              |
| `text/link`           | `#5B4FC4`   | `#C0B8E9`   | Links                                                           |
| `text/on-image`       | `#FFFFFF`   | `#FFFFFF`   | Text on a hero image                                            |
| `text/on-image-muted` | `#FFFFFFC7` | `#FFFFFFC7` | Meta line on a hero image                                       |
| `border/hairline`     | `#E7E7EA`   | `#29292E`   | Row dividers and card hairlines                                 |
| `border/strong`       | `#D6D6DB`   | `#3A3A40`   | Field and control borders                                       |
| `border/focus`        | `#1B1A1F`   | `#F4F4F5`   | Focus ring                                                      |

Data tokens for charts and bars: `data/lavender` `#C0B8E9` / `#8C80D9`, `data/lavender-soft` `#E4E0F7` / `#34304A`, `data/coral` `#FD754D` / `#FE8A67`, `data/purple` `#8C80D9` / `#B3A9EE`, `data/blue` `#5E8FA8` / `#82B0C7` (Light / Dark).

### Status Tones

Six status tones carry every state. Each provides `fg` (text and icon) and `bg` (pill fill). Each tone's word is set in [Status Language](#status-language).

| Tone       | Token prefix      | fg (Light / Dark)     | bg (Light / Dark)     | Word       |
| ---------- | ----------------- | --------------------- | --------------------- | ---------- |
| `positive` | `status/positive` | `#0A6B48` / `#5FD3A4` | `#E2F4EC` / `#143326` | On track   |
| `warning`  | `status/warning`  | `#8A5A06` / `#F2C46A` | `#FCEFD6` / `#33280F` | Watch      |
| `danger`   | `status/danger`   | `#9E2F1C` / `#F49A86` | `#FBE4DF` / `#3A1C16` | At risk    |
| `info`     | `status/info`     | `#4F43A8` / `#C8BFF4` | `#EDEAFB` / `#262142` | With bank  |
| `neutral`  | `status/neutral`  | `#47464D` / `#C4C4CA` | `#F1F1F3` / `#2A2A2F` | Booked     |
| `signed`   | `status/signed`   | `#FFFFFF` / `#1B1A1F` | `#1B1A1F` / `#F4F4F5` | SPA signed |

Rules that are not obvious from the table:

- **Red is strictly for danger:** `status/danger` is for risk conditions and irreversible actions (for example, cancelling a booking).
- **Signed is the only solid pill:** its background is the ink (light) or near-white (dark) and its text is `status/signed/fg`.
- **Colour never travels alone:** every tone appears with its word. Never tint a whole table row or card with a status tone.
- **Coral is one accent:** it marks the Accent button, the active nav icon and selected bars. The landing also uses it for whole sections: With Mortar, the team block and the circle behind the footer. Text on a coral surface is ink, never white. Coral text uses `text/accent` in the app and `#C2461F` on the landing.

### Role Colours

Four pairs name a role: who a booking is waiting on, who owns a task, who is signed in. They are identity, never state, so they never colour a figure, a pill, a row or a chart.

| Role        | Tokens         | fg (Light / Dark)     | bg (Light / Dark)     |
| ----------- | -------------- | --------------------- | --------------------- |
| Sales Admin | `role/sales`   | `#1F7F72` / `#6FD2C2` | `#DDF2EE` / `#13302B` |
| Loan Admin  | `role/loan`    | `#6B7420` / `#D1DA7A` | `#EEF0D5` / `#2A2D12` |
| Legal Admin | `role/legal`   | `#6A4FC4` / `#B9A6F5` | `#ECE7FB` / `#251E40` |
| Manager     | `role/manager` | `#A0386E` / `#F0A3CB` | `#F8E3EE` / `#3A1A2B` |

- **Where they appear:** the `v2/Role Badge` and the role tint behind a staff avatar. Nothing else reads them.
- **Always with the word:** a role colour travels with the role's word, so it reads the same to someone who cannot tell the hues apart.

### Print Cards

`v2/Feature Card` has three print tones for empty states and explanations: `card/signal` `#CE462E` (both modes), `card/paper` `#F2F1EC` / `#26241F`, and `card/ink` `#1B1A1F` / `#0A0A0C` (Light / Dark). Line art sits on them.

### Glass And Overlay Tokens

| Token               | Light       | Dark        | Role                                            |
| ------------------- | ----------- | ----------- | ----------------------------------------------- |
| `glass/float`       | `#FFFFFFB8` | `#1F1C27B8` | Fill of a floating control                      |
| `glass/edge`        | `#FFFFFFD9` | `#FFFFFF14` | Edge of a floating control                      |
| `glass/chip`        | `#FFFFFF29` | `#FFFFFF1F` | Frosted chip on a hero image                    |
| `glass/chip-edge`   | `#FFFFFF5C` | `#FFFFFF38` | Edge of a frosted chip                          |
| `overlay/blur-base` | `#00000003` | `#00000003` | Near-clear base so a blur has a surface to draw |
| `overlay/modal`     | `#00000059` | `#0000008C` | Modal Scrim dim (35% light, 55% dark)           |
| `overlay/focus`     | `#00000014` | `#0000003D` | Focus Scrim dim (8% light, 24% dark)            |

Alpha lives in these tokens because a Figma paint bound to a variable ignores the paint's own opacity. In code the scrim opacity is animated, as [Motion](#motion) sets out. The landing's hero carries no scrim from 900 px, where the claim sits on clear sky. Below 900 px a shade in the colour of the sky covers the top 480 px, so the claim and lead meet 4.5:1 over the facade.

## Spacing

| Token       | Value |
| ----------- | ----- |
| `space/0-5` | 2 px  |
| `space/1`   | 4 px  |
| `space/1-5` | 6 px  |
| `space/2`   | 8 px  |
| `space/3`   | 12 px |
| `space/4`   | 16 px |
| `space/5`   | 20 px |
| `space/6`   | 24 px |
| `space/8`   | 32 px |
| `space/10`  | 40 px |
| `space/12`  | 48 px |
| `space/16`  | 64 px |

Shells, cards and grid gutters sit 16 px apart (`space/4`).

## Radius

| Token         | Value  | Use                                                 |
| ------------- | ------ | --------------------------------------------------- |
| `radius/xs`   | 6 px   | Smallest parts                                      |
| `radius/sm`   | 10 px  | Small controls and menu items                       |
| `radius/md`   | 14 px  | Controls and inputs                                 |
| `radius/lg`   | 20 px  | Cards (`bg/surface`)                                |
| `radius/xl`   | 28 px  | The two shells, the Ask Mortar AI modal             |
| `radius/full` | 999 px | Pills, round buttons, avatars, the Primary ink pill |

## Size And Elevation

| Token              | Value              |
| ------------------ | ------------------ |
| `size/control-sm`  | 32 px              |
| `size/control`     | 36 px              |
| `size/control-lg`  | 44 px              |
| `size/row`         | 48 px (table rows) |
| `size/sidebar`     | 232 px             |
| `size/topbar`      | 64 px              |
| `size/content-max` | 1280 px            |

### Effects

| Style               | Value                                                                                          | Used by                                 |
| ------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------- |
| `v2/Shadow/Card`    | drop 0 1 2 `#0F0F1408`                                                                         | Cards                                   |
| `v2/Shadow/Raised`  | drop 0 1 2 `#0F0F140F` and 0 2 6 `#0F0F140A`                                                   | Raised parts                            |
| `v2/Shadow/Overlay` | drop 0 2 6 `#0F0F140A` and 0 16 40 `#0F0F141A`                                                 | Menus, dialogs, the Ask Mortar AI modal |
| `v2/Shadow/Shell`   | drop 0 20 60 `#0F0F140F`                                                                       | The two shells                          |
| `v2/Glass/Float`    | background blur 24, drop 0 4 12 `#4A33730F`, drop 0 20 48 `#4A337324`, inner 0 1 0 `#FFFFFFCC` | Floating controls                       |
| `v2/Glass/Chip`     | background blur 20                                                                             | Frosted chips on hero images            |

Paint styles: `v2/Scrim/Hero` (the hero image gradient) and `v2/Tint/Warm Card`.

### Materials

| Material        | Rule                                                                                                                                                                                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas          | `bg/canvas`, plain. No dots, no grain, no gradient.                                                                                                                                                                                                                  |
| Porcelain shell | Sidebar and content shell: opaque, `bg/sidebar` and `bg/shell`, `radius/xl`, `v2/Shadow/Shell`.                                                                                                                                                                      |
| Card            | Opaque `bg/surface`, `radius/lg`, `v2/Shadow/Card`, no outline. Never a coloured edge strip.                                                                                                                                                                         |
| Glass           | `glass/float` with `v2/Glass/Float`, only for things that float over content: Sales Chart viewport controls, the Selection Island, the Mortar AI file drop target, frosted chips on hero images, the sticky hero bar, the viewport tips and the scrolled public bar. |
| Opaque overlays | Menus, dialogs, drawers, toasts and the Ask Mortar AI modal stay opaque, with `v2/Shadow/Overlay`.                                                                                                                                                                   |
| Print           | Feature Cards (Signal, Paper, Ink) with line art, for empty states and explanations.                                                                                                                                                                                 |

A source test (`frontend/src/__tests__/surfaces.test.ts`) fails on a translucent fill without a blur.

The focus ring is 2 px solid `border/focus` with a 2 px offset, shown on keyboard navigation (`:focus-visible`) only.

## Imagery

### Hero Images

Each desk's Hero Card carries a generated soft-focus image of one simple object on a plain colour field, with a small localised halftone dot patch. Nine images exist in a Light set and a Dark set, on the Design System page's Imagery section.

| Page         | Light                                      | Dark                                            |
| ------------ | ------------------------------------------ | ----------------------------------------------- |
| Overview     | `frontend/public/heroes/overview.webp`     | `frontend/public/heroes/overview-dark.webp`     |
| Bookings     | `frontend/public/heroes/bookings.webp`     | `frontend/public/heroes/bookings-dark.webp`     |
| Sales Chart  | `frontend/public/heroes/sales-chart.webp`  | `frontend/public/heroes/sales-chart-dark.webp`  |
| Case         | `frontend/public/heroes/case.webp`         | `frontend/public/heroes/case-dark.webp`         |
| Legal        | `frontend/public/heroes/legal.webp`        | `frontend/public/heroes/legal-dark.webp`        |
| Forecast     | `frontend/public/heroes/forecast.webp`     | `frontend/public/heroes/forecast-dark.webp`     |
| What Works   | `frontend/public/heroes/what-works.webp`   | `frontend/public/heroes/what-works-dark.webp`   |
| Team         | `frontend/public/heroes/team.webp`         | `frontend/public/heroes/team-dark.webp`         |
| Upload       | `frontend/public/heroes/intake.webp`       | `frontend/public/heroes/intake-dark.webp`       |
| Add Bookings | `frontend/public/heroes/add-bookings.webp` | `frontend/public/heroes/add-bookings-dark.webp` |
| Settings     | `frontend/public/heroes/settings.webp`     | `frontend/public/heroes/settings-dark.webp`     |

Each file is 1536 by 1024 WebP; the Hero Card crops it to fill. The page follows the theme: the dark file in Dark mode.

The question cards on the [Mortar AI page](#mortar-ai-page) carry these files as 40 px pictures.

Text on a Hero Card's image uses `text/on-image` over the `v2/Scrim/Hero` gradient. The Meta line sits on the weakest part of the image, so on a pale image the scrim is strengthened at the top right until the line reads.

### Landing Images

The landing uses AVIF stills with a WebP fallback, in `frontend/public/landing/v3/`, of an illustrative residential building and the papers around a sale. The page looks the same in light and dark mode, so each photo has one version. The hero photo loads with `fetchpriority="high"`, the booking card's photo loads with it, and the rest load lazily. With motion on, the night photos wait for the first scroll, or for a 4 s pause without one. All are decorative and use empty alt text. `frontend/src/components/landing/landingImages.ts` lists every file.

| Asset                                               | Width In Pixels | Use                                                    |
| --------------------------------------------------- | --------------- | ------------------------------------------------------ |
| `dusk`                                              | 1774, 2560      | The building in the hero                               |
| `night`, `unlit`                                    | 1774, 2560      | The same building at night, windows on and windows off |
| `dusk-blur`, `dusk-soft`                            | 640, 800        | Behind the statement, from 900 px and below it         |
| `unit`                                              | 320, 640        | The empty flat on the hero's booking card              |
| `papers`, `bank`, `approval`, `signing`, `forecast` | 1200            | Behind the product view on each of the five cards      |

### Avatars And Mascot

- **Staff avatars:** generated 3D clay-style heads (`v2/Avatar Photo`, five demo profiles) on their role tint, in `frontend/public/avatars/<name>.webp` (256 px: `nurul-aina`, `farah-izzati`, `tan-mei-ling`, `arvind-raj`, `robert-khoo`). Staff only.
- **Everyone else:** buyers, bankers and solicitors use initials (`v2/Avatar`).
- **Mortar AI mascot:** the existing `/ai-mascot-avatar.png`.

## Icons

Controls and chrome use Lucide (`lucide-react`): a 20 px frame, stroke 2 at 24, coloured like the adjacent text (in Figma the icon stroke binds to the button's label colour).

- **Rules:** An icon supplements a word and never carries meaning or status alone. Every icon-only button has an explicit `aria-label` and an interactive Tooltip. No emoji, and no second icon library.

## Motion

Motion is short, functional and interruptible. Durations are the `v2 Motion` collection and mirror the `--motion-*` properties.

### Durations And Easing

| Token            | Value  | Use                                |
| ---------------- | ------ | ---------------------------------- |
| `motion/fast`    | 120 ms | Hover, press, colour, crossfades   |
| `motion/base`    | 200 ms | Menus, tooltips, toasts            |
| `motion/slow`    | 250 ms | Modals, drawers, panels            |
| `motion/sidebar` | 240 ms | Sidebar collapse and expand        |
| `motion/stagger` | 40 ms  | Delay between rows, at most 6 rows |

| Curve       | Value                            | Use                                                    |
| ----------- | -------------------------------- | ------------------------------------------------------ |
| Ease-out    | `cubic-bezier(0.2, 0.7, 0.3, 1)` | Arriving (`--ease-out`)                                |
| Ease-in     | `cubic-bezier(0.4, 0, 1, 1)`     | Leaving, at about 70% of the arrive time (`--ease-in`) |
| Ease-in-out | `cubic-bezier(0.4, 0, 0.2, 1)`   | Moving in place (`--ease-in-out`)                      |

### Component Patterns

| Part                                       | Motion                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buttons, nav links, rows, chips            | Colour on hover, press scales to 98%, `motion/fast`.                                                                                                                                                                                                                                                                       |
| Checkbox, toggle, segmented control, tabs  | The tick draws, the knob slides, the active pill slides, `motion/fast`.                                                                                                                                                                                                                                                    |
| Add menu, profile menu and Notifications   | The Focus Scrim fades in (dim 0 to 8%, blur 0 to 10 px) with the menu, which fades and scales from 96% out of its trigger, `motion/base` ease-out. They close together, `motion/fast` ease-in.                                                                                                                             |
| Notifications, menus, tooltips             | Fade and scale from 98%. The Add menu, the profile menu and the notification panel dim and blur the page behind them with the Focus Scrim; a tooltip has no scrim and opens after a 300 ms hover delay.                                                                                                                    |
| Modals                                     | The Modal Scrim dims 0 to 35% and blurs 0 to 6 px over the open. The panel rises 8 px, scales from 98% and fades in, `motion/slow` ease-out, landing 40 ms before the scrim finishes. On close the panel leaves first (0 to 120 ms) and the scrim clears 40 to 200 ms, ease-in. Focus moves in and returns to the trigger. |
| Drawers                                    | Slide from their edge, `motion/slow`.                                                                                                                                                                                                                                                                                      |
| Toast and Selection Island                 | Rise 12 px and fade in, `motion/base`. They leave by fading, `motion/fast`.                                                                                                                                                                                                                                                |
| Fold                                       | The row grows and the content fades in, `motion/base` ease-out. It closes in `motion/fast` ease-in and turns round if pressed halfway. Its chevron turns, `motion/fast`. Added and removed list rows and fields that appear after a choice fold too.                                                                       |
| New content in the same place, and results | Fade in and rise 4 px, `motion/base`. Several results come 40 ms apart. A whole report pane fades alone, `motion/fast`. A live update from another window does not replay it.                                                                                                                                              |
| Hero Card                                  | Shrinks into the sticky bar, tied to scroll position.                                                                                                                                                                                                                                                                      |
| Widgets and list rows on first load        | Fade in and rise 4 px, 40 ms apart, at most 6.                                                                                                                                                                                                                                                                             |
| Skeleton                                   | One soft pulse, 1200 ms loop.                                                                                                                                                                                                                                                                                              |
| Figures                                    | Crossfade. They never count up.                                                                                                                                                                                                                                                                                            |
| Mortar AI opening scene                    | Builds in 900 ms, then drifts slowly and answers the pointer and typing. Leaves in 450 ms on the first question. Reduced motion shows it still ([Mortar AI Page](#mortar-ai-page)).                                                                                                                                        |
| Mortar AI thinking                         | One accent dot pulses beside the current check. Only the newest words fade in, over 200 ms. Reduced motion has neither.                                                                                                                                                                                                    |

### Sidebar Motion

Collapse and expand take 240 ms with ease-in-out:

1.  Labels, counts, the wordmark, the name and the role fade out and slide 4 px left in the first 80 ms. On expand they fade in from 120 to 240 ms, 40 ms apart from top to bottom.
1.  The bell, search, Add and Ask fade, and their rows close to 0 height (0 to 120 ms).
1.  The switch narrows to one button over the 240 ms. Its words fade out in the first 80 ms and its icon fades in from 120 to 240 ms. Expanding plays it back.
1.  The width moves from 232 to 72, and the content shell edge follows in the same frame.
1.  The logo, nav icons and avatar stay in one 48 px column and move only vertically.
1.  The theme segments crossfade into the round button (120 to 240 ms).
1.  Hover on the logo crossfades the collapse toggle in over 120 ms.

Changing the view takes 300 ms, and only the part under Search moves. Everything else in the sidebar is the same element before and after. To the dashboard:

1.  `Today` and its threads fade and rise 8 px, 0 to 80 ms.
1.  Add and Ask slide out from behind the search bar, 60 to 200 ms with ease-out.
1.  The group labels and page links come down 12 px and fade in from top to bottom, 8 ms apart, the last one ending at 300 ms.

To Mortar AI the same play runs in reverse. Pressing the other view halfway turns it round from where it is. It starts at the press and runs on transform and opacity, so it neither waits for the page beside it nor holds it up. The part that leaves is out of the tab order at once, and focus stays on the switch. Back and Forward play it too. A direct visit, a refresh, a sign-in, a collapse and a resize do not, and a collapsed rail, the drawer and reduced motion swap at once.

### Public Page Motion

The landing's motion has two forms. From 900 px the scroll drives pinned scenes. Below 900 px nothing is pinned and each block fades in once.

- **Opening, all sizes:** the hero photo grows from a small centred card to the framed hero in about 1 s with `expo.inOut`. The claim's words, the lead line, the booking card and Sign In then settle in with a soft spring. A page opened further down skips it, and the claim and Sign In show within 4 s whatever the line does: after 2.5 s a page still waiting for its motion shows the hero finished, and one waiting only for the photo brings its text in without it.
- **Statement:** from 900 px the hero holds and blurs while “Most bookings stall between the bank and the SPA.” sharpens word by word over it. Below 900 px its words brighten one by one as the line rises.
- **What Changes, from 900 px:** the headline splits in 3D and leaves on both sides, the Before card grows out of the gap, and With Mortar springs out beside it.
- **Five cards, from 900 px:** each card slides over the last with CSS sticky, the covered card falls back, and the product view fills in as its card arrives.
- **Four steps:** one step is open at a time. From 900 px the scroll opens them in turn; a click or a moving mouse does too. Below 900 px a tap opens one, and the open step and its closed row trade heights, so the panel keeps its size.
- **Ending, from 900 px:** dusk falls on the building, its windows light floor by floor, and “Now it’s sold.” arrives with the last floor. A coral circle then fills the window while the footer card rises with it. Below 900 px the building is already lit and the circle is a still shape.
- **Engine:** GSAP with ScrollTrigger and SplitText, and Lenis, load only in the lazy landing motion chunk on `/`. Lenis smooths the wheel, the bar's links and the round button's trip to the top, which takes 1.2 s from anywhere and yields to a wheel or a finger. It also runs below 900 px, for that trip and the links; touch scrolling stays native. Leaving the page destroys Lenis, puts split text back, reverts every timeline and switches ScrollTrigger off, so nothing of it runs in the app.
- **Reduced motion:** `useLandingMotion` is the gate. No `matchMedia`, or `prefers-reduced-motion: reduce`, means no GSAP or Lenis request: every section stands finished, one under the other, and jumps are instant.

### Motion Rules

- **Properties:** animate transform, opacity, clip-path, and blur only on text that is entering, removed after it lands. The FAQ answers and the landing's phone steps also animate their row height. In the app only a fold animates its height, and every fold uses the shared `Fold` in `frontend/src/components/ui/fold.tsx`. A fold in a table row sits inside each cell, so the table stays a table.
- **Fade with opacity alone:** a reveal never sets `visibility: hidden` (GSAP's `autoAlpha`) on text or a control, because the Tab key and screen readers would skip it until it is scrolled to.
- **One thing moves per region.** Leaving is faster than arriving. Nothing blocks a click, and a second click interrupts.
- **Scrims in code:** keep `backdrop-filter` at its final blur and animate only the scrim's opacity, because animating the blur radius is costly.
- **Libraries:** framer-motion v12 handles app layout, presence and modals. Tailwind transitions handle hover and colour. GSAP 3 with ScrollTrigger and SplitText, and Lenis for smooth scroll, load on `/` only by dynamic import. App routes keep native scrolling.
- **Reduced motion:** under `prefers-reduced-motion: reduce`, app movement resolves with a fade of 120 ms or less, and loops stop. Public pages display their final states immediately.
- **In Figma:** motion is prototyped with Smart Animate between variants (matching layer names) and specified on the Motion board on the Design System page. The sidebar has its own spec board.

## Status Language

Status in Mortar is conveyed through explicit written language paired with a status tone. A colour indicator never appears without its word.

- **`Booked` (neutral):** Unit has an active booking deposit paid; document collection is pending.
- **`With bank` (info):** Loan application submitted to panel bank; awaiting credit evaluation.
- **`On track` (positive):** Progression is advancing within SLA benchmarks.
- **`Watch` (warning):** Progression is nearing the maximum stage SLA or has encountered a minor procedural delay.
- **`At risk` (danger):** Progression has exceeded the SLA limit or the buyer's loan application has been rejected.
- **`SPA signed` (signed):** Sale and Purchase Agreement executed; unit counts as legally sold.

Queue row urgency repeats this rigor:

- **`Overdue`:** "Overdue 3 Days" in danger tone, for a task past its due date or a Manager decision past its expected wait.
- **`No Update`:** "No Update 12 Days" in danger tone, for a case with no update for 10 days or more. It is not a missed due date, so it never says Overdue.
- **`Due today`:** "Due today" in warning tone.
- **`Upcoming`:** "In 2 days" in neutral tone.

## Plain Language

Mortar is read by sales, loan and legal staff at a property developer. It is not read by engineers. Every visible string is written in the words those teams already use in the office, and the vocabulary of the system that produces the string never reaches the screen.

Industry terms stay, because the audience uses them daily: SPA, LO, RM, booking, unit, stage, panel bank, disbursement, developer, solicitor. Terms from software, statistics or the data pipeline do not.

Mortar AI is the only user-facing assistant name. Write “Mortar AI Suggests,” “Ask Mortar AI Again,” and “Mortar AI could not check. Try again.” Provider and model names never appear in visible copy, tooltips, accessible names, alt text or toasts. Internal service identifiers and stored origins do not change. Use “Ask Mortar AI,” with a space, throughout the shell and help. The assistant names its sources and never changes a case without an explicit supported staff action.

| Do not write              | Write instead                                     |
| ------------------------- | ------------------------------------------------- |
| Mortar AI · Cached        | Mortar AI checked 2 h ago                         |
| Mortar AI · Live 420 ms   | Mortar AI checked just now                        |
| Mortar AI · Stale         | Mortar AI's answer may be out of date             |
| Mortar AI · Unavailable   | Mortar AI could not check                         |
| Re-Run Mortar AI          | Ask Mortar AI again                               |
| Mortar AI Proposal        | Mortar AI suggests                                |
| Not Analysed By Mortar AI | Mortar AI has not checked this message yet        |
| Snapshot                  | (drop it) "Could not load bookings"               |
| Evidence                  | Update, or the document's own name                |
| No evidence for 8 d       | No update for 8 days                              |
| Fresh                     | Up to date                                        |
| Unknown                   | No recent update                                  |
| Provisional               | Unconfirmed                                       |
| Superseded                | Replaced                                          |
| Signals                   | Buyer response                                    |
| Playbooks                 | What to do                                        |
| Confidence 0.84           | How sure: high / medium / low                     |
| Probability               | Chance                                            |
| Backtest                  | Accuracy check                                    |
| Brier score               | (drop it) state accuracy in a sentence            |
| 95% interval              | Likely range                                      |
| Conversion rate           | How often this stage reaches signing              |
| Seed / canonical          | (drop it) simulation plumbing, not a desk concern |

Rules that are not obvious from the table:

- **Name the thing, not the mechanism.** "Ask buyer for payslip" beats "Request document · Payslip". The user acts on the thing; the record type is ours.
- **Say when, not what state.** Freshness reads as a time ("Mortar AI checked 2 h ago"), never as a cache state. A person can act on a time.
- **Mortar AI acts, it does not report status.** Mortar AI is named because attribution builds trust: someone reading a suggested action should know who suggested it. So Mortar AI takes a verb a person understands ("checked", "suggests", "could not check"), never a system state ("cached", "stale", "unavailable"), and never a latency figure. `Mortar AI · Live 420 ms` tells a sales officer nothing.
- **Errors say what to do.** "Could not load bookings. Try again." Never a raw error string, a status code, or the word snapshot.
- **No abbreviations we invented.** Industry abbreviations are fine; ours are not.
- **Internal names stay internal.** Component names, token names, table names, model names and pipeline stages never appear in a visible string, a tooltip, a toast or an `aria-label`.

## Data Formats

Data formats enforce precision across Malaysian property operations:

- **Money in lists:** Currency prefix `RM`, space, thousands separators, no sen (cents), right-aligned, tabular numerals: `RM 612,800`.
- **Money in KPI cells and Stat Cards:** Abbreviated to one decimal place with lowercase `k` or `m`, exact unrounded value available in a Tooltip: `RM 7.4m`.
- **Dates:** Day number, three-letter month abbreviation, four-digit year: `19 Sep 2026` (never `09/19/2026` or `19/09/26`).
- **Durations:** Short format in tables (`21 d`); conversational format in queue rows and sentences (`21 days`, `4 days ago`).
- **Unit codes:** Geist Mono Medium, uppercase, exactly as entered by the developer: `B-12-03`.
- **Empty values:** Use the shared empty-value marker. Reserve `0` for a measured zero.
- **Percentages:** Whole numbers with percent sign: `73%`.

## Native Controls

Standard HTML browser controls are banned from the codebase due to OS inconsistencies, lack of styling hooks, and accessibility deficiencies. Every browser control maps to a restyled Mortar component:

| Native Browser Control                                  | Banned Reason                                                      | Mortar Replacement | Implementation                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------ | ------------------ | --------------------------------------------------------- |
| `<select>`                                              | OS popup variation, unstyleable options, bad keyboard behavior     | Select and Menu    | Radix / shadcn `Select` + `Menu`                          |
| `<input type="date">`                                   | OS date picker wheels, uncontrollable date formatting              | Date picker        | Calendar (`react-day-picker`) in Popover                  |
| `title` attribute                                       | Delayed display, unstyled browser tooltip, screen reader traps     | Tooltip            | Radix / shadcn `Tooltip` (`bg/inverse` fill)              |
| `<input type="file">`                                   | OS file button, no drag-and-drop feedback, bad layout fit          | Drop Zone          | Custom drop container with drag cues (see note)           |
| `<input type="checkbox">`                               | OS-rendered tickbox, inconsistent sizing and focus ring            | Checkbox           | Radix / shadcn `Checkbox`                                 |
| Default scrollbar                                       | Clashing OS scrollbars, layout reflow, inconsistent track sizing   | Scrollbar          | Global CSS (`scrollbar-width: thin; ::-webkit-scrollbar`) |
| `window.alert()`, `window.confirm()`, `window.prompt()` | Blocks browser thread, unstyleable dialog, breaks single-page flow | Dialog             | Radix / shadcn `Dialog` with focus trap                   |

The one qualification to the table: a browser cannot open a file picker without an `<input type="file">`. The Drop Zone therefore keeps one, rendered `sr-only` with `tabIndex={-1}` and `aria-hidden`, purely as the mechanism the custom control triggers. What is banned is the OS-rendered file button as a visible control, and none appears. Do not "fix" this by removing the input.

The scrollbar is defined once globally in `globals.css`: a transparent track, no arrow buttons and a thin rounded thumb. Never leave default OS scrollbars active, and never hide a scrollbar without a replacement. The landing is the one page that hides it: a thin line at the right edge (`ScrollLine`) appears while the page scrolls, fades 0.8 s after it stops, widens under a pointer and can be dragged. The page still scrolls natively, so the line is hidden from assistive technology.

## Components

Component names are the Figma names. Every component has Light and Dark modes from the same tokens.

### Actions And Inputs

| Component              | Variants                                                                                                         | Rules                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `v2/Button`            | Style Primary, Accent, Secondary, Ghost. Size Default, Small. State Default, Hover, Focus, Disabled. Icon slots. | Primary is the ink pill (`bg/primary`). Accent is coral (`bg/accent`, `text/on-accent`). A Destructive action is a Secondary or Primary button with a danger label and always confirms in a Dialog. Disabled never uses opacity. Press scales to 98%. A Ghost button with words rests on a 6% tint of its text colour (10% on hover), so no action ever looks like bare text; an icon-only one stays clear. Actions never use a text link. |
| `v2/Icon Button`       | Ghost, Secondary, Raised. Badge.                                                                                 | Round. Needs an `aria-label` and a Tooltip.                                                                                                                                                                                                                                                                                                                                                                                                |
| `v2/Segmented Control` | Two or more segments.                                                                                            | The active pill slides. The theme toggle is a Light and Dark segmented control.                                                                                                                                                                                                                                                                                                                                                            |
| `v2/Tabs`              | Tab row.                                                                                                         | The Segmented Control's track and white raised pill, which slides. Too narrow for one row, it wraps or scrolls sideways.                                                                                                                                                                                                                                                                                                                   |
| `v2/Search Field`      | With key chip.                                                                                                   | The sidebar search shows the `/` key chip.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `v2/Field`             | Text, Select, Date. Default, Focus, Error, Disabled.                                                             | A visible label in `v2/Label/S` sits above every field. The error message sits below in `status/danger/fg`. No native select, date input, number spinner or browser autofill colour.                                                                                                                                                                                                                                                       |
| `v2/Checkbox`          | Unchecked, Checked, Indeterminate, Disabled.                                                                     | The label is part of the hit area. Space toggles. Indeterminate shows on a table's select-all.                                                                                                                                                                                                                                                                                                                                             |
| `v2/Toggle`            | On, Off.                                                                                                         | The knob slides.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `v2/Filter Chip`       | Off, On.                                                                                                         | A chip earns its place only when it discriminates between rows or marks a state worth noticing.                                                                                                                                                                                                                                                                                                                                            |
| `v2/Drop Zone`         | Default, Drag Over, Reading.                                                                                     | Replaces the native file input. The whole zone is clickable and keyboard focusable. See [Upload Document](#upload-document).                                                                                                                                                                                                                                                                                                               |

A view offers one Primary action, not one Primary button. When a list repeats the same action on every row or card, it renders Primary on every one. Two different Primary actions never share a view, and filling only the first item of a list is forbidden. The Accent button is the page's one coral action, usually the Hero Card action.

### Data Display

| Component                             | Variants                                         | Rules                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v2/Status Pill`                      | Positive, Warning, Danger, Info, Neutral, Signed | A dot and the tone's word in `v2/Label/S`. Values are in [Status Tones](#status-tones). Signed is the only solid pill.                               |
| `v2/Role Badge`                       | Four roles                                       | Role word on the role tint. Never a status, never clickable on its own. It may carry a name after the word ("Loan Admin · Tan Mei Ling").            |
| `v2/Avatar`                           | Initials or icon, role tinted                    | Buyers, bankers, solicitors.                                                                                                                         |
| `v2/Avatar Photo`                     | Five staff                                       | The demo profiles only.                                                                                                                              |
| `v2/Avatar Stack`                     | Overlapped avatars                               | Shows who holds a booking.                                                                                                                           |
| `v2/KPI Cell`, `v2/KPI Strip`         | Cells in a strip                                 | A figure in `v2/Figure/M` with one short lower-case label and no sentence under it. Exact money sits in a Tooltip.                                   |
| `v2/Stat Card`                        | Plain, Warm                                      | A figure and a short label. One Warm card per page at most.                                                                                          |
| `v2/Table Header Row`, `v2/Table Row` | With checkbox                                    | See [Tables And Selection](#tables-and-selection).                                                                                                   |
| `v2/Bar Row`                          | Label, bar, figure                               | Bars read `data/*` tokens. A selected bar is coral.                                                                                                  |
| `v2/Stage Tracker`                    | Five stages                                      | See [Stage Tracker](#stage-tracker).                                                                                                                 |
| `v2/Timeline Entry`                   | Paper, Mortar AI                                 | What Happened lists the confirmed steps that moved the case, and a message while it is new or waits, newest first. Every message is in Case History. |
| `v2/Chart Card`                       | Chart in a card                                  | Plain bars from tokens, no chart library. Each chart states its values to assistive technology.                                                      |
| `v2/Feature Card`                     | Signal, Paper, Ink                               | Print card with line art, for empty states and explanations.                                                                                         |
| `v2/Empty State`                      | Per page                                         | A Feature Card, one line in `v2/Lead` and the action that fills the page.                                                                            |

#### Stage Tracker

Five stages from booking to signed SPA. Each stage needs its own confirmed evidence: later progress never fills an earlier receipt or date. A signed SPA uses its own evidence, not an appointment or a later loan-agreement label. Parallel bank submissions are attempts, never extra stages. Lapsed or cancelled bookings freeze the tracker at the last reached stage and show the cancellation status pill. Overdue working days are never calculated from calendar silence.

### Suggestion Card

`v2/Suggestion Card` is the only way Mortar AI suggestions appear: a lavender tint card (`bg/tint-lavender`) with the `Mortar AI Suggests` chip, the suggestion in `v2/Body/M`, a reason line and two actions. Nothing changes until a person confirms.

### Tables And Selection

- **Table:** a white card with hairline row dividers (`border/hairline`), rows at `size/row`, a leading 32 px checkbox column with select-all in the header, and no per-row action buttons.
- **Paging:** a table shows 15 rows a page at most. Past 15 rows, a bar under the table reads "Showing 1 To 15 Of 80" on the left and carries Previous Page and Next Page at the bottom right. A table of 15 rows or fewer has no bar.
- **Selection:** ticking the checkbox or clicking the row selects it. A selected row takes `bg/tint-lavender`.
- **Selection Island:** selecting any row raises the glass `v2/Selection Island`, floating at the bottom centre of the content shell, 24 px above its bottom edge. It reads `<N> Selected`, then the actions that apply to the selection (Small buttons; destructive ones danger-labelled), then Ghost `Clear Selection`. It is the live `SelectionIsland` in `frontend/src/components/ui/RowSelection.tsx`.
- **Actions:** Bookings offers Delete, Create Tasks and Export To Excel. Legal offers Record Appointment, Record Signing, Reschedule and Export To Excel. An action that does not fit every selected row is disabled and says why.

### Menus And Overlays

| Component                 | Variants                   | Rules                                                                                                                                                                                                                     |
| ------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v2/Menu`, `v2/Menu Item` | Hover, Focus, Selected     | Opaque, `v2/Shadow/Overlay`. ArrowUp and ArrowDown traverse, type-ahead jumps by initial, Enter picks, Esc closes and returns focus to the trigger.                                                                       |
| `v2/Add Menu`             | Four entries               | See [Add Menu](#add-menu). Sits on a Focus Scrim.                                                                                                                                                                         |
| `v2/Profile Menu`         | Five profiles              | See [Profile Menu](#profile-menu). Sits on a Focus Scrim.                                                                                                                                                                 |
| `v2/Notifications Panel`  | Open                       | A popover over the Focus Scrim, as the Add menu.                                                                                                                                                                          |
| `v2/Dialog`               | Default, Destructive       | Traps focus, Esc dismisses, autofocuses the cancel button on a Destructive dialog. Replaces `alert`, `confirm` and `prompt`. Sits on a Modal Scrim.                                                                       |
| `v2/Drawer`               | Right edge, bottom edge    | Slides from its edge. The Sales Chart unit card is a drawer in fullscreen. Mortar AI's side pane is a drawer from the right over the first view, and from the bottom below `lg`.                                          |
| `v2/Toast`                | Success, Error             | Rises 12 px and fades in. Full-sentence toasts keep their own case.                                                                                                                                                       |
| `v2/Tooltip`              | Single line                | `bg/inverse` fill with a 10 by 6 px pointer in `bg/inverse`, opens after a 300 ms hover delay (a chart mark's `ChartTip` opens at once), Esc dismisses. Replaces `title`. Never holds buttons, links or essential status. |
| Date picker               | Day cell, header, weekdays | Built on shadcn Calendar (`react-day-picker`), restyled. Weeks start on Monday. Arrow keys move the day, PageUp and PageDown move the month, Enter picks, Esc closes. Dates read `19 Sep 2026`.                           |

**Case quick view:** a centred modal card, up to 720 px wide and as tall as its content up to 16 px from the top and bottom edges, scrolling inside beyond that. It opens over Bookings, Overview and the Sales Chart. The Modal Scrim dims the page, and Esc, a scrim click or the close button closes it and returns focus to what opened it. Case actions (record an update, paste a message, What To Do) reuse the same floating sheet, with every field, permission and error state kept.

### Overlay Scrims

| Scrim            | Under                                                                        | Effect                                                                                                                                                                                                                                                                                   |
| ---------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v2/Modal Scrim` | Ask Mortar AI, Sales Chart fullscreen, Dialog                                | Everything below dims 35% (`overlay/modal`, 55% in dark) and blurs 6 px.                                                                                                                                                                                                                 |
| `v2/Focus Scrim` | Add menu, profile menu, Notifications, the booking picker and thread options | The page dims 8% (`overlay/focus`, 24% in dark) and blurs 10 px, except the button that opened it (for Mortar AI, the Today tab or the thread's row), cut out along its own edge and corners with no gap, so the button and its menu stay sharp together. A click outside or Esc closes. |
| None             | Other menus, tooltips                                                        | Other popovers dim nothing.                                                                                                                                                                                                                                                              |

### Ask Mortar AI

`v2/Ask Mortar AI Modal` is a centred modal with states Start, Thinking, Answer and Unavailable. It is opaque, `radius/xl`, `v2/Shadow/Overlay`, 960 x 680 at 1440 x 900 (up to about 16:9), over the Modal Scrim. The pattern is adapted from Kotak's Ask Kopi.

- **Header:** the Mortar AI mascot, the title, a mono context line (`<name> · Your Permitted Bookings · Data To 18 Sep 2026`; Manager `All Departments`), Open In Mortar AI and a round close button.
- **Column:** a centred 640 px reading column.
- **Start:** a greeting in `v2/Lead`, one line saying it never changes a booking, and Try Asking as a 2 x 2 grid of role-specific suggestions.
- **Turn:** the question as a right-aligned bubble, then the answer as plain text on the page at 16 / 26, with no box, mascot or source pill. It draws paragraphs, headings, bulleted, numbered and check lists one level deep, quotes, bold and tables with hairline rows; other markup shows as text, and a wide table scrolls inside itself. A booking ID the answer may name is a link. Under the words come any typed block (a ready-to-copy message to the buyer with language switch and Copy button, a booking progress step line with usual papers, the compact forecast figures and weekly bars, an Analysis, a Projection, composed figures, a diagram, a document, a what-if or a row drawing, each on the same white card with a hairline border. A drawing kept as it was carries `As Of ...`, and each links to the live page), then any Proposal Card, then in the modal Bookings Cited as one list with hairlines (ID, buyer, unit), which the page has in its [side pane](#mortar-ai-page) and says only to a screen reader, then an optional action (for example `Chase All 6`) with a caption saying what it does (`Adds 6 tasks to your Overview. Nothing is sent.`).
- **Analysis:** the same card in the modal, on the Mortar AI page and after a refresh. In order: the takeaway at 17 / 24 (15 / 22 on a phone), a table with hairline rows and right-aligned figures, bars with their values, then one line on what it is based on. Names in the table and beside the bars share one column width. Our own project has a warm row and a coral bar; every other bar is lavender. A figure Mortar does not have reads `No Data`, with no bar. There are four: nearby projects, nearby Bumiputera units, nearby unit types, and a second bank after a rejection, whose units link to their cases. The two nearby comparisons list our project first at 0 km.
- **Projection:** the takeaway at the Analysis size, then one column a month. Recorded months are solid lavender bars, the month under way is a paler one, and after a dashed line each projected month is a purple mark inside a pale band from low to high, never a bar. The figure sits on the mark. With more than 9 months a phone drops the figures and every other month's name. `Month By Month` folds open to a table of every figure.
- **Composed figures:** a 15 / 22 title over one of four forms: headline figures, bars with the longest in coral, a purple line from zero with its points marked, or a table whose figures sit right and words left. A booking ID in a table links to its case.
- **Document:** the kind in small muted type over a 15 / 22 title, then `To` and `Subject` between hairlines when it has them, then the words as an answer sets them. A long one fades out over `Show All`. The pencil turns the words into a text box with `Undo Changes` and `Done`, over `Your Edits Are Not Saved`. Copy keeps the headings, lists and tables.
- **What-if:** the takeaway at the Analysis size, a slider from slower to faster, then two bars a month: lavender at the past pace and coral at the changed one. `Month By Month` folds open to every figure, and the basis begins `An Assumption, Not The Forecast`.
- **Row drawings:** what a row of [Today's cards](#mortar-ai-page) answers with, the same in the modal and after a refresh. Each draws itself in once, within 0.8 s, and shows whole with reduced motion or when read back.
  - **Reading:** the message as it was sent, with who, when and the channel, and a lavender mark on the words the records name: the bank, and an appointment's day. A thin line leads to what Mortar AI read, on lavender while it waits for a person, and a second line to `Waits Now For` beside `If You Confirm`. Confirm, Dispute, Dismiss, the bank named before Confirm and Ask Mortar AI Again are the booking page's own. Once decided it is a plain card with `Confirmed`, `Dismissed` or `Replaced`, by whom, and what the booking waits for now. It always shows the records as they are.
  - **Next step:** the channel and `Why first` chips, the next step at 17 / 24, then the journey as one line of stages. The booking stands at a ring that fills as its days without an update use up the limit, with the days inside it, and is red once they pass it. Under it, `No update for 12 days. The limit is 7 days.` Then `What To Say` with Copy, Call and WhatsApp when the buyer is who to reach, and the person's open tasks on the booking. A phone names only the stage it stands at.
  - **Bank email:** who it goes to, then the flow page's email frame with `Check And Send`, which opens that booking's email screen. Nothing is sent from the chat. Once it is submitted, it reads `This email is no longer waiting to be sent.`
- **Thread cards:** one for each booking thread that Today asked, stacked under the words in the order asked, the same in the modal and after a refresh. The drawing card holds `{buyer} · {unit}` in Inter Medium 14 / 20 with `Open Thread` and a chevron on the right, the question under it in `v2/Text/Secondary`, then the answer drawn as a turn's answer is. While the thread works, the card shows its question over the waiting mark and `Answering`. One that failed reads `Could Not Answer`. An answer with these cards is read from the top.
- **Suggested questions:** one to three short questions Mortar AI wrote for the newest finished answer, as quiet hairline pills under it. They fade in on a line kept for them, so nothing moves. Pressing one asks it and leaves a draft alone, and they go with the next question. One thread shows the same ones on the Mortar AI page and in this window, whichever asked. There are none while an answer is written, after one that stopped or failed, on an earlier day, or when Mortar AI wrote none.
- **Under an answer:** small Copy and Try Again icon buttons with tooltips; Try Again is on the last answer only and asks the question again as a new turn. Beside them, an answer counted without the model reads `Counted From Your Bookings`, and the last answer reads `Check Before Acting`.
- **Waiting:** one small accent dot and one short line naming the current check (`Reading Your Question` before the first one), with no box and no list of checks.
- **Arriving:** the words are written under the check's line, which stays until the answer ends. A table row appears once its line is complete. Nothing types words out on a timer.
- **Stopped:** the words already shown stay, over a quiet `Stopped`. No block or Proposal Card shows for that question.
- **Following:** the thread follows new words only while the person is at the bottom. Scrolling up stops it and shows `Jump To Latest` over the foot of the thread. An answer with an Analysis, a Projection, composed figures or a row drawing stays at its question instead, so it is read from the top. A thread that is opened, on the page or in this window, shows the end of its newest answer, where the suggested questions are.
- **Composer:** one rounded field with Attach on the left and a round Accent send button on the right, which is `Stop` (a square) from the moment a question is sent until its answer ends. Opened from a case, it shows a context chip (`About BK-9001 · ...`). Hints read `Enter to send · Shift+Enter for a new line · Esc to close`.
- **Try Asking:** before the first question, the same questions as the thread's [question cards](#mortar-ai-page), as grey tiles in one column, each with its icon. A page that opens the window with its own questions shows those over the field instead.
- **Unavailable:** a calm banner, and the suggestions still work.
- **Behaviour:** it opens from the sidebar Ask button and from other Ask buttons with the question prefilled. Focus starts in the field and returns to the trigger. It shows the booking's saved thread on a booking page and Today anywhere else, and a turn the server could not save reads `Not Saved`. A proposal is the [Proposal Card](#mortar-ai-page). On phones it fills the screen less 16 px. Answers never change once given, and when nothing matches the modal says so and re-offers the suggestions rather than guessing.

## Mortar AI Page

Mortar AI (`/ai`) is every role's home, in the app's own shells with no Hero Card.

- **Layout:** the [Sidebar](#sidebar), with `Today`, a calendar icon beside it, and its booking threads under Search, next to a centred 720 px column. Below `lg` the sidebar opens from the menu button in the top bar, and the switch sits in that bar.
- **Switch:** under the brand row in the sidebar, and in the top bar below `lg`. Open, it is the words `Mortar AI` and `Dashboard` with no icons, and its white pill slides to the view just opened. It does not slide on a direct visit or with reduced motion. In a collapsed rail it is one 36 px icon button that shows where a click goes: a four-panel grid on Mortar AI, the mascot's face on the dashboard. Its tooltip and accessible name are `Go To Dashboard` or `Go To Mortar AI`. Dashboard returns to the page the person left. The sidebar's middle changes with it ([Sidebar Motion](#sidebar-motion)).
- **Pressing Today:** the whole tab darkens on hover and goes down when pressed, from its own area only: the three dots have their own hover, and the two never light together. Then the question box takes the focus, one soft ring leaves it and fades in 600 ms, and the end of the thread comes into view. It answers the same way when Today is already open. From the drawer the box is not focused, so no keyboard opens, and the ring shows once the drawer has gone. With reduced motion the ring fades in place.
- **Today:** the person's one thread for the Malaysian day. There is no New Chat and no titles. It and the booking threads are saved by the server, so they stay after a refresh or a new sign-in. The page is cleared on sign-out, on a profile switch and by Delete Demo Data. At midnight an open page starts a new Today at its next question.
- **Restoring:** the page shows at once and fills in, with no spinner over the question box. Until the saved list is read, Today and a booking's thread show a quiet `Loading Thread` line where the heading goes, and the composer: neither is shown as new. A thread's turns are read when it is opened, under the same line. A failure shows `Could not load this thread.` with an outline `Try Again`, which stays while it loads; focus then moves to the newest turn. A restored answer is not announced. A withheld turn is one line, `This answer names a booking you can no longer open.` A stopped or failed turn is marked `Stopped` or `Failed`.
- **Find My Bookings:** in the menu of Today's three dots, it opens a picker, 264 px wide, under the tab, with the focus in its search: `Find a booking`, then under `Needs You Today` the bookings from Today's own selectors, eight at most. Typing searches every booking the person may open, those first. With nothing due, it lists bookings with no heading. The picker is no taller than the room under the tab, and its list scrolls under the search field. After a pick from `lg` up, focus moves to the composer. Closed without one, it returns to the dots. A booking has one thread, so picking it again opens it.
- **Booking threads:** indented under Today along a thin line, 32 px rows named `{buyer} · {unit}`, those started or asked today, newest first. A long name is cut short before the unit. The open one is a white pill (`bg/nav-active`). A collapsed rail shows only Today.
- **Earlier:** under a small `Earlier` heading, older booking threads by `{buyer} · {unit}` and earlier days by date (`22 Dec`), newest first: ten, then `Show All` in place, which moves focus to the first row it adds. No heading with nothing under it. An earlier day is read only: its turns, no composer, and the top line `Today > 22 Dec`. Below `lg` they are in the drawer, which closes on a pick.
- **Thread options:** three dots on Today and on each booking thread's row, shown on hover, on keyboard focus, on the open thread, and always on touch. Booking threads offer Open Booking. Today offers Find My Bookings, then Add Booking for Sales Admins and Managers. Add Booking opens the same blank review form as a direct chat request and preserves the current message. Delete Thread comes last on both menus. Delete is off while Today has nothing in it. It asks first (`Delete This Thread?`, then `The booking and its approved tasks stay.` or, on Today, `Your booking threads and approved tasks stay.`), deletes the saved thread on the server first, then stops an answer still arriving, returns to Today and puts focus on the Today tab. A deleted Today opens as new. If that fails, a toast says so and the thread stays. Its Modal Scrim sits above the drawer.
- **In a thread:** a top line `Today > {buyer} · {unit}`, where Today goes back, then the turns, with the composer under them. Questions are about that booking, and only that thread's turns go with them. A thread closes when the person may no longer open its booking, on either view, or when the server refuses its question for that reason. A scripted answer in a thread counts its booking only. A half-typed draft is dropped on leaving a chat.
- **Thread rows on Today:** before the first question, one under the cards for each thread used today: a chat icon, `{buyer} · {unit}`, the number of questions and a chevron, 48 px, a white row with `v2/Shadow/Card`. The row opens the thread. After it they are in the side pane.
- **Opening:** a chat with nothing asked yet is one centred 720 px column whose composer and cards share both edges, with 16 px between the cards. The heading is centred over them, on one line or wrapped: Inter Regular at 48 / 52 and -4%, and `v2/Display/Page` below `sm`. It is `What do you need, {name}?` on Today and where the booking stands in a new booking thread. Nothing here moves when the cards arrive.
- **It never scrolls:** a chat with nothing asked yet holds everything it shows, at any window size, with a long draft, a photo or larger text, and clips nothing. When its height runs out, parts give way in this order: the thread rows, the cards' third, second and first rows, the question cards' pictures (each question becomes a one-line pill), the question cards, then Today's cards. Their place is taken by the side pane's button at the top right. Last, the heading drops to 24 / 28 and the question box scrolls inside sooner. It is worked out from the room there is, before anything is painted, so nothing flickers while the window is dragged.
- **Opening scene:** behind the heading, an open sky over one low skyline, drawn in dots on one canvas. The one thing in the sky is the sun or the moon, low over the roofs at the right, so nothing stands level with the centred heading. Light mode is morning, with a pale coral sun, lavender blocks and a few lit windows. Dark mode is night, with a crescent moon, a few stars and amber windows. The five inks are `--v2-*` tokens mixed into `bg/shell`. Dots are 6 px apart and fill the shell where the page is at least 944 px wide, with the skyline along its foot. Below that they are 5 px apart in a band about 100 px high above the heading. Nothing taller than the skyline stands beside the cards. No dot is drawn behind the heading or the top line of a thread, so text keeps its contrast. A new booking thread has the same scene.
- **Opening scene, moving:** the picture is built from the ground up in 900 ms and nothing waits for it. The pointer stirs the sky like a hand through mist: dots swell and warm along its way, drift on in its direction, part to both sides and settle within 1.5 s. A quick move stirs more than a slow one, and arriving or resting stirs nothing. It works over the cards too, and windows light where the mist passes. Typing opens a small ring of the same mist at each end of the composer, and a press or tap opens one where it lands. At rest thin clouds drift and one window at a time comes on or goes off. It is decorative, takes no pointer events or focus, and stops while the tab is hidden or it is scrolled out of sight. Reduced motion shows one finished, still picture. In the Guided Tour it does not follow the pointer.
- **Question cards:** up to three side by side under the composer, stacked below `sm`: a white card with the 40 px picture of the page the question is about, then the question in `v2/Label/M`. They share the column's width, so two are halves and one is a single row. Pressing one asks it once and leaves a half-typed question in the composer. Today's first is `What Needs Me Today?`. An unanswered question offers them again under it as plain pills.
- **New booking thread:** the heading is the stage the booking page's [Stage Tracker](#stage-tracker) marks and its days, such as `With The Bank, 6 Days`, `Papers Ready To Send, 1 Day` or `SPA Signed`. A stage reached today shows no days. When every bank has said no it is `No Bank Deciding`, with no days. The cards are `Write A Message For 3 Missing Papers`, only while papers are needed; `Add A Follow-Up With The Bank For Tomorrow`, naming who holds the booking, only while someone owes a step and no open task is due that day; and `What Changed Recently?`, only with an update in the last 10 days. A follow-up comes back as a [Proposal Card](#mortar-ai-page) for a person to approve.
- **First question:** the scene, the heading and every card go, and stay gone after a refresh, a stopped answer or a failed one. The scene's dots drop out from the middle to the edges in 450 ms, or it fades in 120 ms with reduced motion. The composer moves to the bottom in 300 ms by transform only and stays the same width from `lg`. On a phone it narrows to clear the Guided Tour button. It is the same element throughout, so focus and draft stay. The thread scrolls to the question, 40 px below the top of the shell. Reduced motion moves nothing. Answers stay plain, with no scene or picture.
- **Today's cards:** two `v2/Widget Card`s side by side under the question cards, stacked where the column is under 576 px. `Waiting For Your Check` holds the bank emails ready to send, then the unconfirmed readings, newest first. `Needs You Today` holds the queue: one row for each booking from Today's own selectors, then the person's open tasks. With nothing to check, the queue takes the full width. The title row is the title, its count and a chevron, and opens the side pane's sheet. Under it are at most three rows of one line, 36 px: the buyer and unit, then the reason at the right in the secondary colour (`Buyer Hesitant`, `Bank Email Ready`, `Bank is silent`). A name too long for its row is cut short before the unit. The whole row is the button and holds no other. An empty queue reads `Nothing to act on today.` Bank emails that did not load are a first row with `Try Again`. Not in a booking's thread or the modal.
- **A row starts a chat:** pressing one opens the booking's own thread and asks there, such as `What is next for Hakim Jalil?`. The answer is one sentence over a [row drawing](#ask-mortar-ai). A row that was settled a moment ago answers `This is no longer waiting for you.` The page never changes to the dashboard.
- **Guided Tour:** starts on Mortar AI (`/ai`) and follows Lim Wei Keat's booking across 27 steps through Today, Lim's booking thread, Lim's booking, Upload Document, Legal, Forecast (including the nearby projects map and Ask analysis), and What Works. Its practice copy runs on an unsaved chat store, builds every figure, draft, drawing, and brief from core functions, approves the chat reminder proposal in place, and returns to the page and chat the person left.
- **Side pane:** beside a started chat from `lg`, 304 px on `bg/shell` behind one hairline, with no box in it. It holds, only when there is something: `Bookings`, those the answers in this chat named, newest answer first and once each (buyer, unit and ID, opening the booking); `Threads`, today's booking threads with their number of questions; `Waiting For Your Check` and `Needs You Today`, with their counts and every row; then the brief. Each is a 32 px heading in the secondary colour that folds its list, over rows of one 36 px line, and the pane has one scroll that fades out above the Guided Tour button's corner. A row for the person drops the unit here and keeps it on its title. A booking thread has only `Bookings`, its own included, and an earlier day only those it named.
- **Side pane's button:** at the top right, in the same place open or closed: a panel icon and, on Today, the count of what waits for a check or needs the person, in a grey chip. Quiet on `bg/shell` when closed, a white raised pill (`v2/Shadow/Raised`) when open, never coral. Its name is `Side Panel`. This device remembers the choice. Before one, the pane is open on Today from 1280 px and closed anywhere else. It opens in 240 ms by its width, as the sidebar does, and at once with reduced motion. The line being read keeps its place, and the draft keeps its focus.
- **Side pane as a sheet:** below `lg`, and over the first view at any width, the same lists open in a [drawer](#menus-and-overlays) on `bg/shell`, at the list whose card title was pressed. The first view has no pane, and shows the button only when Today's cards had to give way. Opening it is not a visit. Closing it gives back the draft, the focus and the scroll as they were.
- **Brief:** last in the side pane, `Since You Last Looked`, or `Since Yesterday` on a first visit: one row for each booking that changed, those in the queue first and in its order, then newest. With no change there is no list. A row asks `What changed recently?` in the booking's thread.
- **Turn:** as in [Ask Mortar AI](#ask-mortar-ai).
- **Proposal Card:** shared with the modal: the title, then on one line who it is for, the booking with its unit and the due date, then Approve and Dismiss. On a waiting new-task card, the due date is an underlined inline button that opens Mortar's date picker (`DateField`, today or later); completing a task or reviewing an update shows its date as text. While a date saves, Approve waits, and a failure keeps the old date with one short line. It is lavender (`bg/tint-lavender`) while it waits for a person, then a plain card reading `Approved`, `Dismissed`, `Expired` or `Failed` with the reason. An update to review has no owner or due date.
- **Composer:** a 56 px pill with a plus button to attach and the round Send. Over it, a small white pill names the dashboard page the person was last on in this visit, such as `Forecast` or `Case BK-9001`, which goes with the question. Its × leaves it out of the next question only. There is none before a dashboard page was opened, after a profile switch or sign-out, or in the Guided Tour. Enter sends and Shift+Enter adds a line. Focus stays in the field. It leaves the Guided Tour button's corner free, and beside the open side pane it is as wide as the thread.
- **Screen readers:** the thread is a named `log`, busy while an answer is written and never live, with a hidden heading on each turn. Each finished or stopped answer is announced once.

## App Shell

### Window And Shells

The window never scrolls at any size or ratio. The canvas is plain `bg/canvas`. The Sidebar shell (x 16, 232 expanded or 72 collapsed, full height minus 32) and the Content shell (fills the rest, 16 px gaps, `bg/shell`, `radius/xl`) are fixed. Only the inside of the Content shell scrolls (`overflow-y: auto`).

Frames in Figma are exactly 1440 x 900, and 1280 x 720 for the small-window state. A "Scrolled" frame shows the same window scrolled. Every route change, back and forward included, lands at the top of the content shell (a `ScrollToTop` component, `history.scrollRestoration` set to `manual`, an instant jump).

### Hero Card

Every page opens with `v2/Hero Card` at the top of the content shell: a hero image (see [Hero Images](#hero-images)), a page numeral (sidebar order; a page outside the sidebar, such as a case or Settings, shows none), a meta line, the big title bottom left, up to three stats as lower-case labels, one Accent action and, beside it, an optional frosted Secondary chip (`glass/chip`).

| Size    | Use                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Compact | Every page, Overview included.                                                                                                          |
| Tall    | Kept for reference.                                                                                                                     |
| Sticky  | The frosted bar the hero shrinks into when the content scrolls (glass), rendered in a portal and fixed to the top of the content shell. |

### Content Grid

Below the hero come sections. A section opens with a header row: the big title left in `v2/Display/Page`, one or two explanatory lines right (420 wide). Cards then sit on a 12-column grid with 16 px gutters. At 1440 x 900 a 4-column card is 352 wide, 6-column 540, 8-column 728 and 12-column 1096. `v2/Widget Card` (Plain, or Warm) is the card of the Overview bento.

### Overview

Overview (`/chase`) is the first sidebar item. It is a bento of `v2/Widget Card` that fits the window and never scrolls from 1280 x 720 up. One Warm card per page at most.

Each role has its own composition, so the page says whose desk it is with the names covered. A figure one card shows is not repeated in another.

| Role        | The page is about | Cards, in reading order                                                                                                                                                                                                   |
| ----------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales Admin | People            | Do This Now, Next Up, Gone Quiet (the count, and a bar for each buyer with no update for 10 days or more), Suggested.                                                                                                     |
| Loan Admin  | Banks and papers  | Do This Now, Next Up, With The Banks (the loans at or past nine working days, and each loan a dot over the days it has waited), Papers (missing, and to send), Financing To Review (rejected, and valued low), Suggested. |
| Legal Admin | Dates             | Do This Now, Next Up, Signings (the next seven days, then Missed, Later when there are any, and No Date Yet as counts), Suggested.                                                                                        |
| Manager     | The team          | KPI strip, 30-Day SPA Rate (Warm), Team Load, Legal Panel Load, Decisions For You, Suggested.                                                                                                                             |

No desk shows a forecast figure or chart. The bars and dots follow the report charts: coral for the longest, or for a loan at or past the usual days, and lavender for the rest. On a desk a reason is plain text behind its tone's dot, not a Status Pill, and one figure in `v2/Figure/L` or `v2/Figure/M` leads each card.

- **Do This Now:** who to reach in `v2/Figure/M`, one line that says why, and the ways to reach them, the rule's own choice first as the Primary button. `What To Say` opens the message in a popover with `Copy`, and with `Send On WhatsApp` when WhatsApp opens with those same words. `Snooze` is a Ghost button in its header. The hero's Accent action is `Open The Case`, for that case, and is the page's only coral button.
- **Next Up:** the cases after it in rank order, each on one line: buyer, unit, reason and how long. The full sentence is in the row's tooltip and on the case. It shows as many whole rows as fit, and `View All` opens All Actions.
- **Fit:** a shorter window shows fewer rows, never half a row. A long name wraps.
- **Phone:** one column that scrolls, Do This Now and Next Up first.
- **Empty desk:** every card stays, each with one line that says what is clear.
- **Loading:** the skeleton keeps the page's own boxes and stays until the bookings and the bankers are both in. Nothing on the page changes after it clears: Mortar AI's wording waits behind `What To Say`.
- **Counts:** the sidebar, the hero's meta line, and Do This Now with Next Up count one queue.

All Actions (`/chase?view=all`) switches its lists with `v2/Tabs`, each with its count.

Suggested always sits inside a [Suggestion Card](#suggestion-card). On a desk it is one slim line: what Mortar AI read or suggests, then the buyer and unit. A reading to review leads, from the booking that has gone longest without an update.

Figures and money rules that carry over:

- **Scope:** a stalled count follows its filters and says what it covers. Stalled booking value stays scoped to the accessible portfolio. Manager figures say Across All Desks.
- **Money beside a name:** exact money sits in the figure's Tooltip. The explanation is full booking prices, not a loss estimate. Where money sits beside a person's name (Team, Team Load), the definition and "the named person owns the chase, not necessarily the delay" are one hover away. Never pair a name with "At Risk". Task creation does not imply a booking is no longer stalled.
- **Follow-ups:** a follow-up reads Awaiting Reply while its task is open, and Closed, No Update Yet (warning) with its result once closed without a later confirmed update. It never reads Answered from a ticked box.

### Navigation

The sidebar is the dashboard's only page navigation. Every role's first item is Overview. A page that leaves the sidebar keeps its route and its guard.

| Role        | Work                                   | Bring In                      | Plan                       |
| ----------- | -------------------------------------- | ----------------------------- | -------------------------- |
| Sales Admin | Overview, Bookings, Sales Chart        | Upload Document, Add Bookings | Forecast, What Works       |
| Loan Admin  | Overview, Bookings, Sales Chart        | Upload Document               | Forecast, What Works       |
| Legal Admin | Overview, Legal, Bookings, Sales Chart | Upload Document               | Forecast, What Works       |
| Manager     | Overview, Sales Chart, Bookings, Legal | Upload Document, Add Bookings | Team, Forecast, What Works |

- **Profile menu, under More:** Settings, then Sign Out.
- **Add menu:** Paste A Message, Upload Document, New Booking and Import A Sheet, by role.
- **Case:** a case keeps Bookings highlighted.

### Sidebar

`v2/Sidebar` has the properties Persona and State (Expanded, Collapsed), and Logo Hover.

**Expanded** (232 wide, `size/sidebar`), top to bottom:

1.  The brand row: the Mortar mark and the wordmark `Mortar` in `v2/Brand`, no project name, with the notification bell at the right end. The collapse toggle is hidden and appears on hover in exactly the same tile as the logo.
1.  The [Mortar AI and Dashboard switch](#mortar-ai-page).
1.  Slash search.
1.  On Mortar AI, [Today and its threads](#mortar-ai-page) in place of the next two.
1.  The Add and Ask buttons.
1.  The page links in three groups, Work, Bring In and Plan, each under a `v2/Nav Group Label`: 12 px muted text with no icon, description, card or fold, so every link shows. A `v2/Nav Link` is a 22 px thumbnail of the page's hero image, the label and a count. Active is a white pill (`bg/nav-active`) with a coral icon.
1.  At the bottom, the profile trigger (Avatar Photo, name, role) and the Light and Dark segmented theme toggle.

**Collapsed:** a 72 px rail with only the logo (it expands on hover in the logo tile), the switch as one button, the page icon tabs with a 24 px hairline where each later group label was (on Mortar AI, Today alone), the profile avatar, and the theme switch as one round button. The bell, search, Add and Ask are hidden.

### Profile Menu

`v2/Profile Menu` is the role switcher, on a Focus Scrim. Top to bottom:

1.  A Signed In As card: Avatar Photo, name, Role Badge and two figures.
1.  Switch Profile: the five demo profiles with Avatar Photos and Role Badges. The current one has a grey row and no tick.
1.  More: Settings, then Sign Out.

Picking a profile keeps the view. Mortar AI stays on Mortar AI, on that person's Today. A dashboard page or a booking stays, with its address, when that person may open it, and otherwise their Overview opens, with no toast. Esc closes the menu and returns focus to the trigger.

### Add Menu

`v2/Add Menu` opens from the sidebar Add button on a Focus Scrim. Entries: Paste A Message, Upload Document, New Booking and Import A Sheet. An entry the role may not use is absent, not disabled. With a booking in context the first two act on that booking; without one they first ask which booking.

## Pages

### Page Rules

- **One focus per page:** a page opens on the answer, the figure, queue or card a person acts on now, and everything else ranks behind it.
- **Progressive disclosure:** long lists and detail wait behind a control that names what it reveals, such as View All or a collapsed section with a count. Calculation notes fold behind "How This Is Counted". Each control is a real button with `aria-expanded`.
- **Chip economy:** a fact true of the whole dataset (demo provenance, generator settings) is stated once on Settings, never repeated as chrome or a badge on every row. A report's as-of date, access scope and signing horizon stay visible because they change the meaning of its numbers.
- **Restraint:** no unnecessary secondary labels. A stat is a figure and a short label, with no sentence under it.

### Sales Chart

The page is an 8-column viewport card with the 3D building (or the Grid view), and a right column.

- **Viewport controls:** glass (`v2/Glass Control`: Icon, Button, Segmented) with 16 px insets. Top left: Building and Grid, and the block presets All, A, B, C. Top right: Expand (`F`) and a `?` that reopens the tips. Bottom right: the zoom stack (zoom in, zoom out, reset). Bottom left: the state legend, which doubles as a filter (`v2/Map Legend`, six states with counts).
- **Right column:** the Aster Heights figures with a single "Booked is not sold" bar and four figures, then Needs Attention quick filters with Booking Owner Everyone and Mine.
- **Hover:** `v2/Unit Tooltip` shows the unit code in Geist Mono, the state and its word, and either `No Booking Holds This Unit` or the desk. It appears on hover or focus.
- **Unit selected:** the interior view with room tabs and the unit card: code, state, buyer initials, booking ID, price, a mini stage tracker, the next step with its owner, Open Case, Ask Mortar AI About This Unit, and Matched Units.
- **Fullscreen:** the same scene in a modal (24 px margin) on a Modal Scrim, with a glass toolbar (title, view switch, presets, Find A Unit, Collapse with `Esc`), the legend, zoom, a figures strip, and the unit card as a right drawer. `F` toggles and `Esc` closes. The camera and selection carry over.
- **First-visit tips:** `v2/Viewport Tips`, a small centred glass modal inside the viewport (Drag To Turn, Scroll To Zoom, Grid View Moves By Keyboard) with a `Don't Show Again` checkbox and `Got It`. The choice is stored in `localStorage` under `mortar.salesChart.tipsHidden`, wrapped in try and catch. Only the viewport behind the tips is blurred and dimmed (`v2/Viewport Focus`).

Unit state tones, each with its word in the legend, tooltip, unit card and each cell's accessible name (such as `B-12-03, Needs Action`):

| State          | Tone         |
| -------------- | ------------ |
| Available      | neutral      |
| In Progress    | info         |
| Loan Approved  | positive     |
| Needs Action   | warning      |
| Release Review | danger       |
| SPA Signed     | signed (ink) |

Rules that are not obvious from the table:

- **Grid:** one table per block, side by side, top floor first, with floor and unit labels in Geist Mono. It is one tab stop. Arrow keys move between cells and across blocks, and Enter selects the unit.
- **Filters:** a filter lights only the units the viewer may open, so its count is the number of units it lights. Other units fade to `bg/surface-muted` with no mark. Needs Action and Release Review follow unit state, so the chip, the figure and the legend agree. Loan Approved, No SPA Appointment reads the case instead, because it cuts across states. Clicking a legend state isolates it in `?state=`.
- **In Progress is info, not grey:** at cell size grey sits too close to the white of Available. It is not called Booked, because every held unit is booked.
- **Booking Owner:** its hint reads "Highlights units; the figures keep their current scope." Never Sold By, which reads as a sales result.
- **Booking price:** the unit card shows the full booking price, never a loss or cash. A unit on another desk reads `Held By {name}'s Desk` with no button. An available unit shows only its swatch, `Available` and its location.
- **Esc:** inside a unit, Esc or Back To Building flies back out and clears the selection. Esc on an open case panel closes the panel alone.

#### Building View

The one 3D surface in the product, scoped to `/sales-chart`. No other surface may use three.js or draw in 3D.

- **Switch:** Building is the default where WebGL works and the window is at least 720 px wide. The choice is remembered under `mortar.salesChart.view`. Without WebGL the Building button is disabled and a Tooltip says the Grid shows the same units.
- **Scene:** a sales-gallery scale model. Each block is a real tower: a double-loaded plate, units 01 onwards left to right along the front and back right to left along the rear, end units projecting 1.2 m; a white slab edge at every floor, fins between bays and a balcony on every unit; a core, water tanks and a crown frame on the roof. The towers stand 30 m apart on a podium, the middle of three set back. A perspective camera with a 30 degree field of view starts from the front left, about 30 degrees above the deck, framed to fit.
- **Site:** the towers stand on a timber plinth with a main road and a side road, lane markings and street trees; an arrival with a guardhouse between two barrier lanes, a drop-off canopy, a water feature and palms; a car park ramp up the podium's side; ventilation bands and a planted edge on the podium; a lawned facility deck with a lap pool and a children's pool on a stone terrace, a lawn and a playground between the towers where the gaps allow, two BBQ pavilions, a glass gym, a hall, a jogging loop, a covered walkway and a row of trees; shade trees round the boundary; and quiet neighbours across the road. Facilities claim deck space in turn and never overlap. Facility labels, the name plate and a north mark show in the front All framing only. The detailed model adds stationary cars in marked bays along the side road, hedges, path edging, lamps, layered tree crowns and ripples on the pools. No people.
- **Shading:** a hemisphere light and one sun from the upper left front cast one soft shadow. The first frame uses flat materials. The light tier keeps them without tone mapping. The detailed tier adds the environment and surface textures, glazed balcony rails, window frames, roof screens and a glazed lobby under the drop-off canopy. The filter returns the towers to the simple see-through geometry. No glow or bloom.
- **Colour:** units and their balconies read the status tokens, so a held unit reads at a distance; available units read `--model-glass`, a pale cool glazing; the frame reads `--model-structure` and the podium `--model-podium`; the site reads the landscape tokens (`--model-plinth`, `-ground`, `-paving`, `-stone`, `-road`, `-lane`, `-lawn`, `-water`, `-foliage`, `-leaves`, `-track`, `-neighbour`, `-band`, `-trunk`, `-asphalt`), the detailed tier's facade reads `--model-panel`, `-frame`, `-rail`, `-lobby` and `-base`, all muted below the status tones; the light reads `--model-sky` and `--model-sky-ground`. In dark mode the model turns to a night model with dark structure, so white SPA Signed units stand out. With a filter on, the units it does not light and all structure turn see-through and take no clicks, and the lit units draw over them. Hover outlines in `text/muted`; selection is a surface ring inside a `text/primary` ring.
- **Pointer model and motion:** nothing moves unless the viewer moves it. The scene renders on demand, never in a loop, and redraws after a lost GPU context returns. Left-drag orbits all the way round, between 0.01 and `Math.PI / 2 - 0.02` radians from overhead; right-drag and two-finger touch pan horizontally, clamped to the site's bounding box. On desktop (1024 px and wider) plain wheel zooms (0.7x to 8x) keeping the ground point under the pointer fixed; below 1024 px wheel zoom needs Ctrl or Meta so plain scroll still scrolls. The block presets reframe over `motion/base`, or at once under reduced motion. A data refresh never moves the camera.
- **Zoom stack:** each click is one step of 1.25x, within the wheel's limits.
- **Click goes inside first:** clicking a unit selects it and looks up its floor plan. When a plan returns, the camera flies into the unit's living room (or first room), and then the unit card appears. When no plan exists or the lookup fails, the view stays outside, frames that unit's block on the side the unit faces, and shows the unit card. Inside a unit, panning is off and a drag turns the view all the way round. Detailed interiors have skirting and opening frames that fade with their wall, ceiling fixtures and floor finishes scaled to the board or tile pattern.
- **Labels:** a pill above each roof names its block. With a block framed, every fifth floor and the top floor are numbered up the corner that sits leftmost on screen, in Geist Mono. All labels are drawn in the DOM over the canvas, never as canvas text.
- **Access:** the canvas is hidden from assistive technology, with a line that points to the Grid, which stays the chart's accessible form. A click that ends a drag never selects.

### Upload Document

A drop zone (`v2/Drop Zone`, Default, Drag Over, Reading) with Choose A File as the one primary action, and the links Paste A Message Instead and Take A Photo. A lock caption names the matching scope. Beside it sits What Mortar Reads (document type to booking update). Below it, Recent Uploads with outcome pills.

| Result state          | What it shows                                                               |
| --------------------- | --------------------------------------------------------------------------- |
| Reading               | Three steps.                                                                |
| Updated Automatically | The applied booking update.                                                 |
| Needs Your Check      | The proposal in a Suggestion Card. Nothing changes until a person confirms. |
| Could Not Match       | A picker for the booking.                                                   |

### Add Bookings

A sibling of Upload Document. Its Hero Card's stats are booked this month, missing loan info and held over 6 weeks. Two choice cards, Import A Sheet and Type One Booking, switch the view; the chosen card takes the lavender selection tint. The drop zone carries the template links. Beside it, What The Sheet Needs lists required and optional columns and Booking Settings. Below it, Recent Imports.

| State            | What it shows                                         |
| ---------------- | ----------------------------------------------------- |
| Review           | Row outcomes: Ready, To Fix, Warning, Already Booked. |
| Type Bookings In | The unsold-unit picker.                               |
| Added            | The result and Undo This Import.                      |

### Case

One page per booking, in three parts: what to do, what happened, and the details. The page never scrolls, at any window size or ratio. A part with more than fits scrolls inside its own card, and a fade at its edge says so. The page answers to the content shell's own size (`frontend/src/components/case-v2/case.css`), so a collapsed sidebar counts too.

| Room in the shell                              | Arrangement                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| 860 px wide or more                            | Do This Now over What Happened, with Details at the side          |
| 600 to 859 px wide, 520 px tall or more        | Do This Now over What Happened and Details                        |
| 600 px wide or more, under 520 px tall         | Do This Now beside What Happened or Details, picked with two tabs |
| Under 600 px wide                              | Do This Now over What Happened or Details, picked with two tabs   |
| A small phone, or any window under 440 px tall | One part at a time, picked with three tabs, the step first        |

The hero gives its height back first: a full image on a tall window, one row of words on a short one. It holds the way back to Bookings, the case before and after, the buyer's name, and the unit, project, price and booking date. Under it the five stages are one line. The current stage is coral with the days in it, and a stage opens its dates in a popover.

**Do This Now** is one card with one headline, one line why, what the step needs, then its buttons. It looks the same in every state.

- **One source at a time.** A reading or uploaded paper that waits for a person comes first, with the words it was read from. Then comes a buyer's concern, unless the flow's card holds a decision, which must stay within reach. Then comes the flow's own card. One that only waits gives way to the plain instruction (`frontend/src/components/case-v2/pickStep.ts`).
- **One main button at most.** It is coral for the person whose step it is, and ink for anyone else who may do it. Checking what waits is a step for anyone who can, so its `Confirm` is always coral. The title reads `Do This Now` for that person and `Next Step` for the others, with the owner's face and name.
- **Nothing is confirmed unseen.** The words a step rests on keep a readable height. When a window is too short for that, the whole card scrolls.
- **What arrives waits its turn.** A message or paper that lands while the page is open shows as a lavender strip with `Check It`, so the card never changes under the person's hand.
- `More` holds `Pass To`, `Copy Message`, `Add Task` and `Close Case`. The bank emails open over the page.

**What Happened** is the booking's story, newest first: the confirmed steps that moved it, papers of one day as one row, and a message while it is new or waits for a check. Each row has an icon on its Status Tone, joined by a line. A row that arrived since this person's last look has a solid icon, a lavender ground and a `New` pill until they next open the booking. On a first look only the latest row is lit. A row with more to say opens in place, one at a time: the message, each paper with its date, the banker, or the offer with `View Document`. `See All` opens Case History, and `Add Update` holds what comes in.

**Details** is one line each for Papers, Banks, Financing Risk, Buyer, Tasks, Booking Facts and Team, with its value and a dot when it needs care. A line opens a side panel that lines up with its title.

**Usual Papers** opens from the Papers line. It lists the six papers a bank loan usually needs, one row each with a pill: `Needed` (Warning), `To Send` (Info) with the bank's name, or `On File` (Positive), needed first. A segment bar above colours each paper by its own state. `Ask For All Missing` shows for Sales Admin and Loan Admin while a paper is needed. A cash buyer needs only the IC copy. In the message dialog, `Open WhatsApp` is a Secondary button beside `Copy` for a message to the buyer; once the text is edited, the note `Copy Your Edited Message` takes its place.

**Compare Nearby Projects** is a secondary button on the Sales Chart unit card while `offersComparison` is true. Its dialog leads with one sentence that states the result whichever project is better, then a table with the booking's own project on top in the selection tint, then the message to copy. `Copy Message` is its one Accent button. On a phone each project is two lines, never a sideways scroll. While it is on offer, `Add Task` is never the Accent button. When What Works kept the comparison, it is also the card's step, with one quiet link under it, `Learned By Mortar`, to What Works. The quick view and Suggested carry the same link; a dense list row shows the step alone. The booking's size is a likely one, so it reads “About 950 sq ft”, and the price per sq ft reads “about” in the sentence.

### Forecast

- **Manager order:** the 30-day verified SPA rate first, then booked against expected, then What To Change (eligible now, with a sensitivity table), then the detailed reports collapsed, then Nearby Projects.
- **Ask:** a 28 px secondary pill with the sparkle on four Manager cards: beside How This Is Counted on 30-Day SPA Rate and Expected By Day 30, after the title on What To Change, and at the right of the Nearby Projects heading. It opens the [Ask window](#ask-mortar-ai). The first three send that card's own question, and What To Change answers with an Analysis. Nearby Projects sends nothing: the window offers two questions as centred pills above the box, over a new or a started thread, until it closes, and each answers with an Analysis.
- **First view:** at 1280 x 720, 1440 x 900 and 1920 x 1080 it holds the headline figures and the whole of What To Change, and Detailed Reports starts below. Under 860 px tall the hero is 136 px and the gaps tighten; type keeps its size. A shorter window and a phone scroll.
- **Nearby Projects:** an illustrated map beside a table of every fact. The map is drawn in the page, with streets, a river and a park from the palette, our project in the middle in coral, rings at 1, 2 and 3 km, and each nearby project in purple at its true distance. The records hold no direction, and the table's note says so. Hover, focus and tap open a project's price, share sold and days to SPA, and mark its row; Escape closes it.
- **Reports:** five booking-backed reports: Signing Outlook; Approved, Awaiting SPA; Where Bookings Are Waiting; Conversion And Turnaround; Lost Bookings. The choice lives in `?report=`, and an unknown value falls back to Signing Outlook.
- **Meaning:** estimates refer to signing by each booking's day-30 deadline, not the next calendar month. Recorded appointments are a separate fact, not promised signings. Show the report date, sample and access scope, distinguish missing evidence from zero, and call monetary totals booking value rather than revenue or guaranteed recoveries. An estimate is not a recorded signing, a booking value is not collected revenue, and a missing historical sample is not zero. No alternate-data runs, placeholder parameters or claims of proven business accuracy.
- **Accuracy and cohort:** Signing Outlook's How This Is Counted ends on the accuracy check: one sentence on what the method expected at the cut-off against what happened, the bands where it was over-confident, a four-row band table (Signing Chance, Bookings, Expected, Happened) and "Simulated history; not measured on real bookings." No Brier score. Conversion And Turnaround opens on the intake dates (Booked From, Booked To) and a stacked bar of what happened to those bookings. On a Sales Admin's view figures say "of your bookings"; on a Loan or Legal view, which drops a booking as it signs, the cohort figure reads "Not shown here" with the reason.
- **Tables:** the read-only table pattern, with the paging bar.

### What Works

- **Order:** the Hero Card, the scenario buttons, then one row of four cards in the order the reasoning goes. The whole page fits 1280 x 720 without scrolling. The cards go two by two, then one by one, as the page narrows.
- **Scenario buttons:** Run Scenario A and Run Scenario B. Coral marks the one to run next and the lavender selection tint the one on the cards. Neither hints at its result. Run Again stands beside them.
- **The four cards:** The Hunch, what looked best in past bookings. The Fair Test, two groups split by chance and how many signed in each. The Verdict, a Status Pill, Kept (`positive`) or Dropped or Nothing Kept (`neutral`), what changes and on how many open bookings, with a link to All Actions and Undo after Kept. What Was Hidden, what was built into the scenario, and a pill, Mortar Was Right (`positive`) or Mortar Was Wrong (`warning`).
- **On arrival:** Run Scenario A plays by itself, each time the page opens. That play stores, keeps and undoes nothing. If an earlier press kept a step, The Verdict says it still comes first and holds Undo Kept Step.
- **Before and during a run:** each card says in one sentence what it will hold, over blank bars or a closed panel. A run fills the cards left to right in about 3 seconds, What Was Hidden last. With reduced motion they fill at once.
- **Figures:** every one comes from the run. One phrase in each sentence is weight 500.
- **Words:** a method term never shows. Say "a fair test", "two groups by chance" and "no clear difference". The screen never says AI did it.

### Other Pages

Bookings, Legal, Team and Settings take the Hero Card, a header row and cards built from the components above. Bookings and Legal use the table pattern with the Selection Island. Settings holds the project layout and demo data controls, and only the Manager saves.

### Page States

Every main page has designed states, on the Website v2 page:

| State             | Design                                                          |
| ----------------- | --------------------------------------------------------------- |
| Empty             | A Feature Card, one line and the action that fills the page.    |
| Loading           | Skeletons on `bg/hover`. The hero keeps its image.              |
| Error             | An inline message with a danger pill and Try Again, or a toast. |
| Collapsed sidebar | The 72 px rail.                                                 |
| 1280 x 720        | The small-window state.                                         |
| Dark              | The same layout on the Dark tokens.                             |

## Public Pages

FAQ (`/faq`) and sign-in (`/sign-in`) use the Soft Ledger tokens and typefaces. The landing (`/`) has its own fixed palette and typeface. `SiteShell` wraps the FAQ only; the landing and sign-in are standalone. The landing and FAQ scroll in document flow. `/app` redirects to Mortar AI (`/ai`).

### Landing

The landing follows one example booking, unit `A-09-06`, from booked to signed. `/` shows it to everyone, signed in or not, and Sign In leads to `/sign-in`. The approved Figma frames sit side by side, [desktop at 1440 px and phone at 390 px](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=212-33). The palette is fixed in `landing.css`: paper `#FCFCFA`, shell `#F2F1EC`, ink `#1B1A1F` and coral `#FD754D`, the same in light and dark mode.

- **Bar:** a floating pill with the Mortar mark and, from 900 px, the links How It Works, Mortar AI, The Team and FAQ. A coral Sign In stands apart on the right. The pill is white over the hero and turns to glass over 500 px of scroll as the first page slides over it. Sign In turns white over the coral team block. Below 900 px the bar holds the pill and Sign In only.
- **Focus:** every control has one ring, a white band inside an ink line, so it shows on photos, paper and coral. It does not follow the theme stored for the app. On the four steps from 900 px the ring sits inside the step.
- **One Sign In at a time:** the bar leaves as the closing section brings its own Sign In, and the closing one waits until the bar has gone.
- **Hero:** “Booked Is Not Sold. Signed Is.” over the building at dusk, the lead line, and a booking card that names the unit, the buyer, the wait and the papers missing.
- **What Changes:** the same work Before and With Mortar, four lines each, on a shell card and a coral card.
- **From Booked To Signed:** five numbered cards, Papers, Bank, Approval, Signing and Forecast. Each pairs a short text with a product view over a photo. The views are drawings; nothing in them can be clicked.
- **Mortar AI:** It Reads, It Suggests, You Approve, It Records, as four steps where one is open.
- **The team:** a coral block with Nurul Aina, Tan Mei Ling, Arvind Raj and Robert Khoo, each with an avatar, name, role and one sentence about the job.
- **FAQ:** four questions in one card, the first one open.
- **Closing and footer:** the building at night with “Signed. Now it’s sold.” and Sign In, then a coral circle with the footer card on it: the tagline, Product, Company and Code links, and `Mortar` set across the card in coral.
- **Round button:** a glass Back To Top button appears once the hero is behind, and its ring fills with the scroll. It rises above the footer's wordmark. Below 900 px it steps aside while a link or a control passes under it.
- **Below 900 px:** sections stack in one column, with the product view above its text, and every target is at least 44 px. From 600 px the pairs, cards, desks and footer open into two columns.

### Footer

`SiteShell` renders the `contentinfo` footer directly after the page column on `/faq`. It sits in document flow on `bg/canvas` with a 1 px `border/hairline` top edge. The landing brings its own footer card, described in [Landing](#landing).

- **Layout:** the brand spans the row above the three link columns on phones, with one column below 360 px. From 720 px, the brand and links share a four-column row.
- **Brand:** the 28 px mark and `v2/Brand` wordmark link home, immediately followed by the current-year copyright and the tagline in `v2/Body/S` with `text/secondary`.
- **Links:** `v2/Label/M` titles label the groups. Links use `v2/Body/S` with `text/secondary` and `text/primary` on hover or focus. Each row has a 24 px target.
  - **Product** holds Chase List (`/chase`), Bookings (`/bookings`), Legal (`/legal`) and Forecast (`/forecast`).
  - **Company** holds FAQ (`/faq`), Dashboard (`/chase`) and Design (Figma, new tab).
  - **Code** holds GitHub (new tab).

### Sign-In

`/sign-in` opens directly on Choose A Desk. From 900 px, a two-pane canvas places the chooser in a column up to 440 px wide beside an inset `bg/shell` pane with `radius/xl` and `v2/Shadow/Shell`. Below 900 px the chooser is a single column up to 520 px wide, and the tower pane is hidden. At heights of 720 px or less, profile rows compact from 72 to 56 px. The page never scrolls: when the window is still too small, the chooser and the tower pane scale down to fit (`useFitToBox`).

- **Header:** a 20 px Mortar mark and home link sit above Choose A Desk and “No password needed.”
- **Profiles:** a labelled Radix radio group lists Nurul Aina, Farah Izzati, Tan Mei Ling, Arvind Raj and Robert Khoo. Each surface card holds an avatar, name, role and a desk description. The stored profile is preselected. The selected card has `v2/Shadow/Raised` and an ink check. The scope line reads “Access to your assigned cases only.” or “Access to all cases.” for the Manager.
- **Keyboard:** Tab reaches the home link, the radio group and Continue in order. Arrow keys move and select within the group. Enter submits. Each radio is named by its profile and role and described by its desk line.
- **Continue:** the full-width Primary button reads Continue As {Name}. It saves the selected profile and opens Mortar AI (`/ai`) for every role, where workspace requests use the signed demo session. The profile persists under `mortar.profile`, with the persona under `mortar.persona`.
- **Tower:** the decorative pane is hidden from assistive technology. The hovered or selected profile highlights illustrative cells; a radio that takes focus is selected. Sales Admin lights owned units, Loan Admin bank cases, Legal Admin booked units and Manager Watch and At Risk units. The rest dim over `motion/base`.

### FAQ

`/faq` opens with Frequently Asked Questions in `v2/Display/Page` and “What Mortar is, who uses it and how to read it.” in `v2/Lead`. The centred column is up to 760 px wide, with 56 px of space above the title after the 64 px bar. The questions are `h2` elements in `v2/Title/Card`. Answers use `v2/Body/M` and `text/secondary`. One `bg/surface` card with `radius/lg`, `v2/Shadow/Card` and `border/hairline` dividers holds the full list.

## Acceptance

A screen or component ships when these criteria hold across both light and dark modes:

1.  **No raw hex values:** No hex color value exists outside `globals.css`; components read semantic CSS tokens exclusively.
2.  **Zero native controls:** No native `<select>`, `<input type="date">`, `<input type="file">`, `title` tooltips, browser dialogs, or default OS scrollbars appear anywhere.
3.  **Explicit status wording:** Every status indication displays an explicit text label; no state relies on color alone.
4.  **Accessible contrast and focus:** All text meets or exceeds WCAG AA 4.5:1 contrast in both light and dark modes, including the Meta line over a hero image, except the white label on the Accent action (`#FFFFFF` on `#FD754D`, 2.68:1). Every interactive control displays the 2px focus ring with 2px offset on keyboard navigation.
5.  **Tabular numerals:** All monetary figures and elapsed day counters are right-aligned in tables and rendered with tabular numerals.
6.  **Single primary action:** A view offers one Primary action, not one Primary button. Where a list repeats that same action per row or card, every item renders it Primary; what never appears is a second, different Primary action on the same view, or a list that fills the first item and leaves the rest secondary.
7.  **Fixed App Window:** At 1440 x 900 and 1280 x 720, only the app's content shell scrolls. The app remains usable at 1024 px with no horizontal scroll.
8.  **Dual-mode verification:** Every view is inspected and verified in both light mode and dark mode before completion.
9.  **Landing:** The claim, lead line, booking card and Sign In fit the first viewport at 1440 x 900, 1280 x 720 and 390 x 844. Every desktop scene runs in either direction. No size from 320 px up scrolls sideways or cuts a product view. All text meets 4.5:1 against the photo or colour behind it, or 3:1 from 24 px up. The round button covers no link or control below 900 px, and no frame shows two Sign In buttons.
10. **Footer scope:** The `SiteShell` footer appears on `/faq` only, as a static block at the end of the document. No desk, redirect, 404 or sign-in route renders it, and no layout reserves height for it.
11. **Sign-In:** The five profiles are usable with Tab and arrow keys. Enter opens Overview for the selected profile. At 1024 x 600 the chooser fits in one viewport.
12. **Title Case:** Headings, subheadings, lead lines under titles, empty-state text, card titles, button labels, form labels, menu items and footer text are Title Case, capitalising every word including short ones (A, And, To, The); acronyms (SPA, RM, FAQ) stay in capitals; data values, placeholders, aria-labels and full-sentence toasts or tooltips keep their own case. A lead line written as a complete sentence is the carve-out: it takes sentence case and a full stop, as [Text Case](#text-case) sets out.
13. **Materials hold:** Cards are opaque `bg/surface` with `v2/Shadow/Card` and no outline or coloured edge strip. Only floating things are glass. Menus, dialogs and the Ask Mortar AI modal are opaque.
14. **Plain language:** Every visible string, tooltip, toast and `aria-label` reads in the words a sales, loan or legal officer uses. No cache state, snapshot, seed, score, interval, model name or component name appears anywhere on screen, per [Plain Language](#plain-language).
15. **Reduced Motion:** The landing shows every section finished on first paint and makes no GSAP or Lenis request. Public anchor jumps are instant, the bar and chooser show final states, and app transitions follow the reduced-motion limits in [Motion Rules](#motion-rules).
16. **FAQ:** All question headings remain in order within one card. The card and the footer fit both themes without horizontal scrolling.
17. **Landing Bundle:** ScrollTrigger, SplitText and Lenis live in one lazy build chunk and stay out of the entry chunk and HTML preloads. Only the landing with motion allowed requests it.

## Do And Do Not

### Do

- **Do** read all colours, radii, spacing and durations from the tokens in this document, never raw values.
- **Do** pair every status colour with an explicit, visible status word.
- **Do** keep table rows at `size/row` and controls at `size/control`.
- **Do** format all currency with tabular numerals, thousands separators and the `RM` prefix without sen.
- **Do** verify contrast against the 4.5:1 WCAG AA floor in both light and dark modes before committing.
- **Do** route all user confirmation flows through restyled Dialog components.
- **Do** put every Mortar AI suggestion in a Suggestion Card, and leave the change to a person.
- **Do** keep the landing's one example booking (`A-09-06`) the same from the hero to the last card.

### Do Not

- **Do not** use glass anywhere except the floating things listed in [Materials](#materials), and never on a menu, dialog or the Ask Mortar AI modal. Limit gradients to the documented hero image scrims.
- **Do not** run a coloured strip, bar, rule or accent edge along any border of a card, stat card or panel. Urgency, risk and status are carried by the pill and its word.
- **Do not** use coral for anything but the Accent button, the active nav icon, selected bars, the sun, the lit windows and the stirred mist of the Mortar AI opening scene, and the landing's coral sections, or red for anything but danger and irreversible actions. Role colours stay on the Role Badge, the avatar tint and the public pages' role dot.
- **Do not** put software, statistics or data-pipeline vocabulary in a visible string, tooltip, toast or `aria-label`: cache states, snapshots, seeds, probabilities, scores, intervals, model names or component names. Industry terms (SPA, LO, RM, panel bank) stay, and so does Mortar AI, which is a named assistant the staff refer to; what goes is the machine state bolted to it.
- **Do not** apply colored background washes or zebra striping to table rows.
- **Do not** let the app window or Overview bento scroll.
- **Do not** count a figure up or animate a scrim's blur radius. Keep animation within the properties in [Motion Rules](#motion-rules).
- **Do not** add a per-row action button to a table. Actions live on the Selection Island.
- **Do not** use emoji as icons, or import a secondary icon set beyond Lucide.
- **Do not** load Manrope outside the landing, load any other typeface family, or style app text outside the approved scale.
- **Do not** invoke native `window.alert()`, `window.confirm()`, or `window.prompt()`.
- **Do not** render native `<select>`, `<input type="date">`, or `<input type="file">` elements as visible controls. The Drop Zone's hidden input is the documented exception; see [Native Controls](#native-controls).
- **Do not** place two different Primary actions on one view.
- **Do not** intercept native scroll outside the landing's Lenis setup, or make the story depend on animation for its content.
- **Do not** reintroduce video, autoplay or a looping background to any surface in the product. The Building view renders on demand and moves only on input.
- **Do not** mount the `SiteShell` footer outside `/faq`, or make any layout reserve height for it.

## See Also

- [Mortar Design System In Figma](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5): the public Figma file. Source of truth for token names, component variants, and layout specifications. Website v2 holds the approved app screens.
- [ADR 0031](/docs/decisions/0031-v2-soft-ledger-design-system.md) covers the Soft Ledger app shell.
- [ADR 0036](/docs/decisions/0036-public-pages-gsap-scroll-story.md) covers the public pages and landing motion.
- [Design Research Index](/docs/research/design/README.md): index of design sources and foundational studies.
- [House Markdown Style Guide](/docs/agents/markdown-style.md): rules for ATX headings, line limits, and table formatting.
- [Mortar Project Guidelines](/AGENTS.md): engineering conventions and Bun workspace scripts.
- [Mortar Agent Notes](/docs/agents/notes.md): developer architecture and agent implementation notes.
