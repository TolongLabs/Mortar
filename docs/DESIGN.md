# Design: Mortar

The visual specification for Mortar, an internal operations tool for a Malaysian property developer. It is the approved v2 design for the app shell, called Soft Ledger: exact tokens for typeface, colour, layout and motion, and every component and page. The build follows it through the revamp issues #253, #254, #255, #256 and #257, and the public pages keep their own values (see [Public Pages](#public-pages)). Where this document and a research page disagree, this one wins. Conventions for code live in [AGENTS.md](/AGENTS.md) and [docs/agents/notes.md](/docs/agents/notes.md).

The [Mortar Design System](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5) in Figma (public, view only) and this document use the same token and component names, so a design and its build compare line by line. The Design System page holds the tokens and components (sections `v2 · 01` to `v2 · 09`). The Website v2 page holds the approved app screens for every role and state. The Website page holds the current build and the Ask Mortar AI modal. Decisions are recorded in [ADR 0031](/docs/decisions/0031-v2-soft-ledger-design-system.md).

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
    1.  [Avatars And Mascot](#avatars-and-mascot)
1.  [Icons](#icons)
1.  [Motion](#motion)
    1.  [Durations And Easing](#durations-and-easing)
    1.  [Component Patterns](#component-patterns)
    1.  [Sidebar Motion](#sidebar-motion)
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
    1.  [Other Pages](#other-pages)
    1.  [Page States](#page-states)
1.  [Public Pages](#public-pages)
    1.  [Public Page Tokens](#public-page-tokens)
        1.  [Public Page Type](#public-page-type)
        1.  [Public Page Colour](#public-page-colour)
        1.  [Landing Panel Tokens](#landing-panel-tokens)
        1.  [Public Page Radius And Shadow](#public-page-radius-and-shadow)
    1.  [Landing](#landing)
    1.  [Footer](#footer)
    1.  [Sign-In](#sign-in)
1.  [Acceptance](#acceptance)
1.  [Do And Do Not](#do-and-do-not)
    1.  [Do](#do)
    1.  [Do Not](#do-not)
1.  [See Also](#see-also)

## Decisions

| Question        | Decision                                                                                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look            | Soft Ledger: calm neutral greys, near-borderless white cards with whisper shadows, big tight light-weight titles and figures, and colour that comes mainly from each page's hero image.                                                             |
| Accent          | Coral `#FD754D` is the single accent (the Accent button, the active nav icon, selected bars). Lavender marks Mortar AI and selection. An ink pill is Primary. Red stays for danger.                                                                 |
| Type            | Inter for the interface, for what Mortar AI says and for one-line lead sentences, Geist Mono for unit codes and booking IDs. No serif and no third family in the app.                                                                               |
| Materials       | A plain canvas. Two opaque porcelain shells (sidebar and content) with `radius/xl`. Opaque white cards with `v2/Shadow/Card` and no outline. Glass only for things that float over content. Menus, dialogs and the Ask Mortar AI modal stay opaque. |
| Window          | The window never scrolls at any size or ratio. Only the inside of the content shell scrolls.                                                                                                                                                        |
| Pages           | Every page opens with a Hero Card holding a generated image, a page numeral, the title and up to three stats. Overview is every role's home and a bento that never scrolls.                                                                         |
| Overlays        | Modals dim 35% and blur 6 px. The Add menu and profile menu dim 8% and blur 10 px, like an iOS long-press menu. Other popovers have no scrim.                                                                                                       |
| Native controls | None. Select, date picker, menu, tooltip, file drop, checkbox and scrollbar are Mortar components (Radix/shadcn restyled). No alert, confirm or prompt.                                                                                             |
| Modes           | Light and dark from one token set (the `v2 Color` collection has Light and Dark modes).                                                                                                                                                             |
| Icons           | Lucide (`lucide-react`), 20 px frame, stroke 2 at 24, coloured like adjacent text.                                                                                                                                                                  |
| Motion          | Short, functional and interruptible. Animate position, size, opacity and colour only. Reduced motion turns every move into a fade.                                                                                                                  |
| Public pages    | The landing, FAQ and sign-in are not part of v2 and keep their own section and values.                                                                                                                                                              |

The app shell has no gradient except the hero image scrim. Tokens kept in Figma but unused by screens: `bg/canvas-start` and `bg/canvas-end` (equal to `bg/canvas`), `glass/panel`, `glass/sidebar`, `v2/Glass/Panel`, `v2/Grain/Canvas` and `v2/Canvas/Light`. Components not used by screens: `v2/Scrim (DEPRECATED)`, `v2/Page Header (DEPRECATED)`, `v2/Ask Mortar AI Panel (DEPRECATED)`, `v2/Nav Item` (replaced by `v2/Nav Link`), `v2/Nav Group Label`, `v2/Project Switcher` and `v2/Demo Clock Card`. Build none of them.

## Typeface

Two families, loaded as webfonts with `font-display: swap`: Inter for the interface, for what Mortar AI says, and for one-line lead sentences and the Mortar AI greeting, and Geist Mono for unit codes, booking IDs and tabular data. Mortar loads no serif.

| Style            | Family And Weight  | Size / Line | Tracking | Use                                        |
| ---------------- | ------------------ | ----------- | -------- | ------------------------------------------ |
| v2/Display/Cover | Inter Regular      | 96 / 100    | -5%      | Cover and brand moments                    |
| v2/Display/Hero  | Inter Regular      | 64 / 72     | -5%      | Hero Card title (Tall)                     |
| v2/Display/Page  | Inter Regular      | 34 / 40     | -4%      | Page and header-row titles                 |
| v2/Figure/L      | Inter Regular      | 40 / 44     | -4%      | Large figures                              |
| v2/Figure/M      | Inter Regular      | 30 / 34     | -4%      | KPI and widget figures                     |
| v2/Title/Card    | Inter Medium       | 17 / 24     | -1%      | Card titles                                |
| v2/Brand         | Inter Bold         | 17 / 22     | -1%      | The wordmark `Mortar`                      |
| v2/Body/M        | Inter Regular      | 15 / 22     | -0.5%    | Body text, suggestions, Mortar AI replies  |
| v2/Body/S        | Inter Regular      | 13 / 18     | 0        | Secondary text, table cells, helper text   |
| v2/Label/M       | Inter Medium       | 14 / 20     | -0.5%    | Buttons, nav links, tabs                   |
| v2/Label/S       | Inter Medium       | 12 / 16     | 0        | Status pills, field labels                 |
| v2/Caption       | Inter Regular      | 12 / 16     | 0        | Captions                                   |
| v2/Numeral       | Inter Light        | 15 / 20     | 0        | The page numeral on a Hero Card            |
| v2/Lead          | Inter Regular      | 19 / 27     | -1%      | One-line explanations, Mortar AI greeting  |
| v2/Mono/Data     | Geist Mono Medium  | 13 / 18     | 0        | Unit codes, booking IDs, reference numbers |
| v2/Mono/Small    | Geist Mono Regular | 12 / 16     | 0        | Chips, context lines, small data           |

Rules that are not obvious from the table:

- **Tabular figures:** Figures, money amounts and booking age counters use tabular numerals (`font-variant-numeric: tabular-nums`).
- **No third family:** Never load or declare one in the app. The public pages keep Geist, as [Public Page Type](#public-page-type) sets out.
- **A lead line is larger, not another family:** `v2/Lead` (the `v2-lead` class) sets a one-line lead sentence and the Mortar AI greeting in Inter at 19 / 27. Suggestions, answers and notes at 15 px are `v2/Body/M`. No serif is loaded or declared; `frontend/src/__tests__/typefaces.test.ts` fails if one returns.
- **Bold by meaning:** In a suggestion or note, Inter Medium may mark the one phrase that carries the meaning (the status or the action, such as "Buyer Withdrawing" or "ask for the missing document"). Never bold a lone figure or ID, and leave the line plain when no phrase is key.

### Text Case

Headings, subheadings, lead lines under titles, empty-state text, card titles, button labels, form labels, menu items and footer text are Title Case, capitalising every word including short ones (A, And, To, The); acronyms (SPA, RM, FAQ) stay in capitals; data values, placeholders, aria-labels and full-sentence toasts or tooltips keep their own case.

One carve-out applies to lead lines. A lead line written as a complete sentence is set in sentence case and ends with a full stop; Title Case still applies to a lead line that is a phrase. The landing's lead line is the example: "The AI operations layer that names the blocker on every stuck booking." The same reading governs card body copy, which is prose rather than a label: the card title above it stays Title Case. Mortar AI's replies and the one-line explanations in `v2/Lead` are sentences, so they take sentence case and a full stop.

## Colour

Components consume semantic tokens from the `v2 Color` collection (Light and Dark modes) and never write raw hex values. Token names below are the Figma names, used verbatim. A bound Figma paint ignores paint opacity, so any alpha lives in the token itself.

### Surface And Text Tokens

| Token                 | Light       | Dark        | Role                                            |
| --------------------- | ----------- | ----------- | ----------------------------------------------- |
| `bg/canvas`           | `#EAEAEC`   | `#0C0C0E`   | The plain ground behind both shells             |
| `bg/shell`            | `#F3F3F5`   | `#141416`   | The content shell                               |
| `bg/sidebar`          | `#F7F7F8`   | `#18181B`   | The sidebar shell                               |
| `bg/surface`          | `#FFFFFF`   | `#1E1E22`   | Cards                                           |
| `bg/surface-muted`    | `#F4F4F6`   | `#232327`   | Muted wells and table headers                   |
| `bg/hover`            | `#EDEDF0`   | `#2A2A2F`   | Hover and skeleton fill                         |
| `bg/nav-active`       | `#FFFFFF`   | `#2A2A2F`   | The active Nav Link pill                        |
| `bg/tint-warm`        | `#FDEDE6`   | `#2B1E19`   | Warm Widget Card, Warm Stat Card                |
| `bg/tint-lavender`    | `#EBE8F9`   | `#22202E`   | Suggestion Card, Mortar AI reply, selected rows |
| `bg/tint-rose`        | `#F6ECEA`   | `#2A2022`   | Rose tint                                       |
| `bg/primary`          | `#1B1A1F`   | `#F4F4F5`   | Primary button                                  |
| `bg/primary-hover`    | `#2E2D33`   | `#FFFFFF`   | Primary hover                                   |
| `bg/accent`           | `#FD754D`   | `#FD754D`   | Accent button, active nav icon, selected bars   |
| `bg/accent-hover`     | `#EF5F35`   | `#FE8A67`   | Accent hover                                    |
| `bg/inverse`          | `#1B1A1F`   | `#F4F4F5`   | Tooltip fill                                    |
| `bg/scrim`            | `#000000`   | `#000000`   | Scrim base colour                               |
| `text/primary`        | `#1B1A1F`   | `#F4F4F5`   | Default text                                    |
| `text/secondary`      | `#47464D`   | `#C4C4CA`   | Secondary text                                  |
| `text/muted`          | `#7A7980`   | `#8E8D94`   | Muted text and placeholders                     |
| `text/on-primary`     | `#FFFFFF`   | `#1B1A1F`   | Text on Primary                                 |
| `text/on-accent`      | `#FFFFFF`   | `#FFFFFF`   | Text on Accent                                  |
| `text/accent`         | `#C2461F`   | `#FE9A7C`   | Coral used as text                              |
| `text/link`           | `#5B4FC4`   | `#C0B8E9`   | Links                                           |
| `text/on-image`       | `#FFFFFF`   | `#FFFFFF`   | Text on a hero image                            |
| `text/on-image-muted` | `#FFFFFFC7` | `#FFFFFFC7` | Meta line on a hero image                       |
| `border/hairline`     | `#E7E7EA`   | `#29292E`   | Row dividers and card hairlines                 |
| `border/strong`       | `#D6D6DB`   | `#3A3A40`   | Field and control borders                       |
| `border/focus`        | `#1B1A1F`   | `#F4F4F5`   | Focus ring                                      |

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
- **Coral is one accent:** it marks the Accent button, the active nav icon and selected bars. Coral as text uses `text/accent`, not `bg/accent`.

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

Alpha lives in these tokens because a Figma paint bound to a variable ignores the paint's own opacity. In code the scrim opacity is animated, as [Motion](#motion) sets out.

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

| Material        | Rule                                                                                                                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas          | `bg/canvas`, plain. No dots, no grain, no gradient.                                                                                                                                                         |
| Porcelain shell | Sidebar and content shell: opaque, `bg/sidebar` and `bg/shell`, `radius/xl`, `v2/Shadow/Shell`.                                                                                                             |
| Card            | Opaque `bg/surface`, `radius/lg`, `v2/Shadow/Card`, no outline. Never a coloured edge strip.                                                                                                                |
| Glass           | `glass/float` with `v2/Glass/Float`, only for things that float over content: Sales Chart viewport controls, the Selection Island, frosted chips on hero images, the sticky hero bar and the viewport tips. |
| Opaque overlays | Menus, dialogs, drawers, toasts and the Ask Mortar AI modal stay opaque, with `v2/Shadow/Overlay`.                                                                                                          |
| Print           | Feature Cards (Signal, Paper, Ink) with line art, for empty states and explanations.                                                                                                                        |

A source test (`frontend/src/__tests__/surfaces.test.ts`) fails on a translucent fill without a blur.

The focus ring is 2 px solid `border/focus` with a 2 px offset, shown on keyboard navigation (`:focus-visible`) only.

## Imagery

### Hero Images

Every page's Hero Card carries a generated soft-focus image of one simple object on a plain colour field, with a small localised halftone dot patch. Nine images exist in a Light set and a Dark set, on the Design System page's Imagery section.

| Page                 | Light                                     | Dark                                           |
| -------------------- | ----------------------------------------- | ---------------------------------------------- |
| Overview             | `frontend/public/heroes/overview.webp`    | `frontend/public/heroes/overview-dark.webp`    |
| Bookings             | `frontend/public/heroes/bookings.webp`    | `frontend/public/heroes/bookings-dark.webp`    |
| Sales Chart          | `frontend/public/heroes/sales-chart.webp` | `frontend/public/heroes/sales-chart-dark.webp` |
| Case                 | `frontend/public/heroes/case.webp`        | `frontend/public/heroes/case-dark.webp`        |
| Legal                | `frontend/public/heroes/legal.webp`       | `frontend/public/heroes/legal-dark.webp`       |
| Forecast             | `frontend/public/heroes/forecast.webp`    | `frontend/public/heroes/forecast-dark.webp`    |
| Team                 | `frontend/public/heroes/team.webp`        | `frontend/public/heroes/team-dark.webp`        |
| Upload, Add Bookings | `frontend/public/heroes/intake.webp`      | `frontend/public/heroes/intake-dark.webp`      |
| Settings             | `frontend/public/heroes/settings.webp`    | `frontend/public/heroes/settings-dark.webp`    |

Each file is 1536 by 1024 WebP; the Hero Card crops it to fill. The page follows the theme: the dark file in Dark mode.

Text on the image uses `text/on-image` over the `v2/Scrim/Hero` gradient. The Meta line sits on the weakest part of the image, so on a pale image the scrim is strengthened at the top right until the line reads.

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

| Part                                      | Motion                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buttons, nav links, rows, chips           | Colour on hover, press scales to 98%, `motion/fast`.                                                                                                                                                                                                                                                                       |
| Checkbox, toggle, segmented control, tabs | The tick draws, the knob slides, the active pill slides, `motion/fast`.                                                                                                                                                                                                                                                    |
| Add menu and profile menu                 | The Focus Scrim fades in (dim 0 to 8%, blur 0 to 10 px) with the menu, which fades and scales from 96% out of its trigger, `motion/base` ease-out. They close together, `motion/fast` ease-in.                                                                                                                             |
| Notifications, menus, tooltips            | Fade and scale from 98%. The Add menu, the profile menu and the notification panel dim and blur the page behind them with the Focus Scrim; a tooltip has no scrim and opens after a 300 ms hover delay.                                                                                                                    |
| Modals                                    | The Modal Scrim dims 0 to 35% and blurs 0 to 6 px over the open. The panel rises 8 px, scales from 98% and fades in, `motion/slow` ease-out, landing 40 ms before the scrim finishes. On close the panel leaves first (0 to 120 ms) and the scrim clears 40 to 200 ms, ease-in. Focus moves in and returns to the trigger. |
| Drawers                                   | Slide from their edge, `motion/slow`.                                                                                                                                                                                                                                                                                      |
| Toast and Selection Island                | Rise 12 px and fade in, `motion/base`. They leave by fading, `motion/fast`.                                                                                                                                                                                                                                                |
| Hero Card                                 | Shrinks into the sticky bar, tied to scroll position.                                                                                                                                                                                                                                                                      |
| Widgets and list rows on first load       | Fade in and rise 4 px, 40 ms apart, at most 6.                                                                                                                                                                                                                                                                             |
| Skeleton                                  | One soft pulse, 1200 ms loop.                                                                                                                                                                                                                                                                                              |
| Figures                                   | Crossfade. They never count up.                                                                                                                                                                                                                                                                                            |
| Mortar AI thinking                        | Three dots 200 ms apart, check lines tick in.                                                                                                                                                                                                                                                                              |

### Sidebar Motion

Collapse and expand take 240 ms with ease-in-out:

1.  Labels, counts, the wordmark, the name and the role fade out and slide 4 px left in the first 80 ms. On expand they fade in from 120 to 240 ms, 40 ms apart from top to bottom.
1.  The bell, search, Add and Ask AI fade, and their rows close to 0 height (0 to 120 ms).
1.  The width moves from 232 to 72, and the content shell edge follows in the same frame.
1.  The logo, nav icons and avatar stay in one 48 px column and move only vertically.
1.  The theme segments crossfade into the round button (120 to 240 ms).
1.  Hover on the logo crossfades the collapse toggle in over 120 ms.

### Motion Rules

- **Properties:** animate only position, size, opacity and colour. No bounce, spin, blur-in or parallax.
- **One thing moves per region.** Leaving is faster than arriving. Nothing blocks a click, and a second click interrupts.
- **Scrims in code:** keep `backdrop-filter` at its final blur and animate only the scrim's opacity, because animating the blur radius is costly.
- **Libraries:** framer-motion v12 (already a dependency) for layout, presence and modals. Tailwind transitions for hover and colour. No other animation dependency.
- **Reduced motion:** under `prefers-reduced-motion: reduce`, every move becomes a fade of 120 ms or less, and loops stop.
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

- **`Overdue`:** "Overdue 3 Days" in danger tone, for a task past its due date or a Manager decision past its expected wait. This is what Overview's due or overdue figure counts.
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
- **Empty values:** Em dash (`—`), never `0`, `N/A`, `None`, or an empty space.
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

The scrollbar is defined once globally in `globals.css`: a transparent track, no arrow buttons and a thin rounded thumb. Never hide scrollbars, and never leave default OS scrollbars active.

## Components

Component names are the Figma names. Every component has Light and Dark modes from the same tokens.

### Actions And Inputs

| Component              | Variants                                                                                                         | Rules                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v2/Button`            | Style Primary, Accent, Secondary, Ghost. Size Default, Small. State Default, Hover, Focus, Disabled. Icon slots. | Primary is the ink pill (`bg/primary`). Accent is coral (`bg/accent`, `text/on-accent`). A Destructive action is a Secondary or Primary button with a danger label and always confirms in a Dialog. Disabled never uses opacity. Press scales to 98%. |
| `v2/Icon Button`       | Ghost, Secondary, Raised. Badge.                                                                                 | Round. Needs an `aria-label` and a Tooltip.                                                                                                                                                                                                           |
| `v2/Segmented Control` | Two or more segments.                                                                                            | The active pill slides. The theme toggle is a Light and Dark segmented control.                                                                                                                                                                       |
| `v2/Tabs`              | Tab row.                                                                                                         | The active pill slides.                                                                                                                                                                                                                               |
| `v2/Search Field`      | With key chip.                                                                                                   | The sidebar search shows the `/` key chip.                                                                                                                                                                                                            |
| `v2/Field`             | Text, Select, Date. Default, Focus, Error, Disabled.                                                             | A visible label in `v2/Label/S` sits above every field. The error message sits below in `status/danger/fg`. No native select, date input, number spinner or browser autofill colour.                                                                  |
| `v2/Checkbox`          | Unchecked, Checked, Indeterminate, Disabled.                                                                     | The label is part of the hit area. Space toggles. Indeterminate shows on a table's select-all.                                                                                                                                                        |
| `v2/Toggle`            | On, Off.                                                                                                         | The knob slides.                                                                                                                                                                                                                                      |
| `v2/Filter Chip`       | Off, On.                                                                                                         | A chip earns its place only when it discriminates between rows or marks a state worth noticing.                                                                                                                                                       |
| `v2/Drop Zone`         | Default, Drag Over, Reading.                                                                                     | Replaces the native file input. The whole zone is clickable and keyboard focusable. See [Upload Document](#upload-document).                                                                                                                          |

A view offers one Primary action, not one Primary button. When a list repeats the same action on every row or card, it renders Primary on every one. Two different Primary actions never share a view, and filling only the first item of a list is forbidden. The Accent button is the page's one coral action, usually the Hero Card action.

### Data Display

| Component                             | Variants                                         | Rules                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `v2/Status Pill`                      | Positive, Warning, Danger, Info, Neutral, Signed | A dot and the tone's word in `v2/Label/S`. Values are in [Status Tones](#status-tones). Signed is the only solid pill.                    |
| `v2/Role Badge`                       | Four roles                                       | Role word on the role tint. Never a status, never clickable on its own. It may carry a name after the word ("Loan Admin · Tan Mei Ling"). |
| `v2/Avatar`                           | Initials or icon, role tinted                    | Buyers, bankers, solicitors.                                                                                                              |
| `v2/Avatar Photo`                     | Five staff                                       | The demo profiles only.                                                                                                                   |
| `v2/Avatar Stack`                     | Overlapped avatars                               | Shows who holds a booking.                                                                                                                |
| `v2/KPI Cell`, `v2/KPI Strip`         | Cells in a strip                                 | A figure in `v2/Figure/M` with one short lower-case label and no sentence under it. Exact money sits in a Tooltip.                        |
| `v2/Stat Card`                        | Plain, Warm                                      | A figure and a short label. One Warm card per page at most.                                                                               |
| `v2/Table Header Row`, `v2/Table Row` | With checkbox                                    | See [Tables And Selection](#tables-and-selection).                                                                                        |
| `v2/Bar Row`                          | Label, bar, figure                               | Bars read `data/*` tokens. A selected bar is coral.                                                                                       |
| `v2/Stage Tracker`                    | Five stages                                      | See [Stage Tracker](#stage-tracker).                                                                                                      |
| `v2/Timeline Entry`                   | Message, Update, Mortar AI                       | One entry per message or confirmed update, newest first. A Mortar AI entry is a suggestion until a person confirms it.                    |
| `v2/Chart Card`                       | Chart in a card                                  | Plain bars from tokens, no chart library. Each chart states its values to assistive technology.                                           |
| `v2/Feature Card`                     | Signal, Paper, Ink                               | Print card with line art, for empty states and explanations.                                                                              |
| `v2/Empty State`                      | Per page                                         | A Feature Card, one line in `v2/Lead` and the action that fills the page.                                                                 |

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
| `v2/Drawer`               | Right edge                 | Slides from its edge. The Sales Chart unit card is a drawer in fullscreen.                                                                                                                                                |
| `v2/Toast`                | Success, Error             | Rises 12 px and fades in. Full-sentence toasts keep their own case.                                                                                                                                                       |
| `v2/Tooltip`              | Single line                | `bg/inverse` fill with a 10 by 6 px pointer in `bg/inverse`, opens after a 300 ms hover delay (a chart mark's `ChartTip` opens at once), Esc dismisses. Replaces `title`. Never holds buttons, links or essential status. |
| Date picker               | Day cell, header, weekdays | Built on shadcn Calendar (`react-day-picker`), restyled. Weeks start on Monday. Arrow keys move the day, PageUp and PageDown move the month, Enter picks, Esc closes. Dates read `19 Sep 2026`.                           |

**Case quick view:** a centred modal card, up to 720 px wide and as tall as its content up to 16 px from the top and bottom edges, scrolling inside beyond that. It opens over Bookings, Overview and the Sales Chart. The Modal Scrim dims the page, and Esc, a scrim click or the close button closes it and returns focus to what opened it. Case actions (record an update, paste a message, What To Do) reuse the same floating sheet, with every field, permission and error state kept.

### Overlay Scrims

| Scrim            | Under                                         | Effect                                                                                          |
| ---------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `v2/Modal Scrim` | Ask Mortar AI, Sales Chart fullscreen, Dialog | Everything below dims 35% (`overlay/modal`, 55% in dark) and blurs 6 px.                        |
| `v2/Focus Scrim` | Add menu, profile menu                        | The page dims 8% (`overlay/focus`, 24% in dark) and blurs 10 px. A click outside or Esc closes. |
| None             | Notifications, menus, tooltips                | Other popovers dim nothing.                                                                     |

### Ask Mortar AI

`v2/Ask Mortar AI Modal` is a centred modal with states Start, Thinking, Answer and Unavailable. It is opaque, `radius/xl`, `v2/Shadow/Overlay`, 960 x 680 at 1440 x 900 (up to about 16:9), over the Modal Scrim. The pattern is adapted from Kotak's Ask Kopi.

- **Header:** the Mortar AI mascot, the title, a mono context line (`<name> · Your Permitted Bookings · Data To 18 Sep 2026`; Manager `All Departments`), New Chat and a round close button.
- **Column:** a centred 640 px reading column.
- **Start:** a greeting in `v2/Lead`, one line saying it never changes a booking, and Try Asking as a 2 x 2 grid of role-specific suggestions.
- **Turn:** the question as a right-aligned bubble. Mortar AI's reply sits in a lavender speech card with the mascot and a source pill (Counted From Your Bookings or From Mortar's Data), then an expandable `N checks completed` row with the tools as mono chips, then the answer with key figures in medium weight, then Bookings Cited as mono chips that open the case, then an optional action (for example `Chase All 6`) with a caption saying what it does (`Adds 6 tasks to your Overview. Nothing is sent.`), and follow-up chips.
- **Thinking:** three pulsing dots and live check lines.
- **Composer:** one rounded field with Attach on the left and a round Accent send button on the right. Opened from a case, it shows a context chip (`About BK-9001 · ...`). Hints read `Enter to send · Shift+Enter for a new line · Esc to close`.
- **Unavailable:** a calm banner, and the suggestions still work.
- **Behaviour:** it opens from the sidebar Ask AI button and from Ask buttons with the question prefilled. Focus starts in the field and returns to the trigger. The chat lives until the page closes. On phones it fills the screen less 16 px. Answers never change once given, and when nothing matches the modal says so and re-offers the suggestions rather than guessing.

## App Shell

### Window And Shells

The window never scrolls at any size or ratio. The canvas is plain `bg/canvas`. The Sidebar shell (x 16, 232 expanded or 72 collapsed, full height minus 32) and the Content shell (fills the rest, 16 px gaps, `bg/shell`, `radius/xl`) are fixed. Only the inside of the Content shell scrolls (`overflow-y: auto`).

Frames in Figma are exactly 1440 x 900, and 1280 x 720 for the small-window state. A "Scrolled" frame shows the same window scrolled. Every route change, back and forward included, lands at the top of the content shell (a `ScrollToTop` component, `history.scrollRestoration` set to `manual`, an instant jump).

### Hero Card

Every page opens with `v2/Hero Card` at the top of the content shell: a hero image (see [Hero Images](#hero-images)), a page numeral (sidebar order, `00` for pages outside the sidebar), a meta line, the big title bottom left, up to three stats as lower-case labels, one Accent action and, beside it, an optional frosted Secondary chip (`glass/chip`).

| Size    | Use                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Compact | Every page, Overview included.                                                                                                          |
| Tall    | Kept for reference.                                                                                                                     |
| Sticky  | The frosted bar the hero shrinks into when the content scrolls (glass), rendered in a portal and fixed to the top of the content shell. |

### Content Grid

Below the hero come sections. A section opens with a header row: the big title left in `v2/Display/Page`, one or two explanatory lines right (420 wide). Cards then sit on a 12-column grid with 16 px gutters. At 1440 x 900 a 4-column card is 352 wide, 6-column 540, 8-column 728 and 12-column 1096. `v2/Widget Card` (Plain, or Warm) is the card of the Overview bento.

### Overview

Overview (renamed from Today; the `/chase` route renames with it) is every role's home and the first sidebar item. It is a bento of widgets that never scrolls: a KPI strip, then rows of `v2/Widget Card` that share the shell height (CSS grid with `fr` rows and `minmax`). One Warm card per page at most.

Below a set height the lowest-priority widget hides first, then lists show fewer rows with a View All link.

| Role                    | Widgets                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Sales Admin, Loan Admin | KPI strip, My Queue, Suggested, Expected Signings By Week, Who Holds Each Booking. Loan Admin also has Expected By Stage. |
| Legal Admin             | My Queue, Suggested, Panel Load, Signing Outlook.                                                                         |
| Manager                 | 30-Day SPA Rate (Warm), Team Load, Legal Panel Load, Decisions For You, Suggested.                                        |

Suggested always sits inside a [Suggestion Card](#suggestion-card).

Figures and money rules that carry over:

- **Scope:** a stalled count follows its filters and says what it covers. Stalled booking value stays scoped to the accessible portfolio. Manager figures say Across All Desks.
- **Money beside a name:** exact money sits in the figure's Tooltip. The explanation is full booking prices, not a loss estimate. Where money sits beside a person's name (Team, Team Load), the definition and "the named person owns the chase, not necessarily the delay" are one hover away. Never pair a name with "At Risk". Task creation does not imply a booking is no longer stalled.
- **Follow-ups:** a follow-up reads Awaiting Reply while its task is open, and Closed, No Update Yet (warning) with its result once closed without a later confirmed update. It never reads Answered from a ticked box.

### Navigation

The sidebar is the only navigation. Every role's first item is Overview. A page that leaves the sidebar keeps its route and its guard.

| Role        | Sidebar pages                                          |
| ----------- | ------------------------------------------------------ |
| Sales Admin | Overview, Bookings, Sales Chart                        |
| Loan Admin  | Overview, Bookings, Sales Chart                        |
| Legal Admin | Overview, Legal, Bookings                              |
| Manager     | Overview, Team, Forecast, Sales Chart, Bookings, Legal |

- **Profile menu, under More:** Forecast (desk roles), Sales Chart (Legal Admin) and Settings (everyone), then Sign Out.
- **Add menu:** Upload Document, New Booking and Import A Sheet reach their pages from here.
- **Case:** a case keeps Bookings highlighted.

### Sidebar

`v2/Sidebar` has the properties Persona and State (Expanded, Collapsed), and Logo Hover.

**Expanded** (232 wide, `size/sidebar`), top to bottom:

1.  The brand row: the Mortar mark and the wordmark `Mortar` in `v2/Brand`, no project name, with the notification bell at the right end. The collapse toggle is hidden and appears on hover in exactly the same tile as the logo.
1.  Slash search.
1.  The Add and Ask AI buttons.
1.  The page links. A `v2/Nav Link` is a 22 px thumbnail of the page's hero image, the label and a count. Active is a white pill (`bg/nav-active`) with a coral icon.
1.  At the bottom, the profile trigger (Avatar Photo, name, role) and the Light and Dark segmented theme toggle.

There is no Simulated Data footer.

**Collapsed:** a 72 px rail with only the logo (it expands on hover in the logo tile), the page icon tabs, the profile avatar, and the theme switch as one round button. The bell, search, Add and Ask AI are hidden.

### Profile Menu

`v2/Profile Menu` is the role switcher, on a Focus Scrim. Top to bottom:

1.  A Signed In As card: Avatar Photo, name, Role Badge and two figures.
1.  Switch Profile: the five demo profiles with Avatar Photos and Role Badges. The current one has a grey row and no tick.
1.  More: Forecast, Legal or Settings by role, then Sign Out.

Picking a profile opens that role's home, Overview. Esc closes the menu and returns focus to the trigger.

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
- **Site:** the towers stand on a timber plinth with a main road and a side road, lane markings and street trees; an arrival with a guardhouse between two barrier lanes, a drop-off canopy, a water feature and palms; a car park ramp up the podium's side; ventilation bands and a planted edge on the podium; a lawned facility deck with a lap pool and a children's pool on a stone terrace, a lawn and a playground between the towers where the gaps allow, two BBQ pavilions, a glass gym, a hall, a jogging loop, a covered walkway and a row of trees; shade trees round the boundary; and quiet neighbours across the road. Facilities claim deck space in turn and never overlap. Facility labels, the name plate and a north mark show in the front All framing only. No cars or people.
- **Shading:** a hemisphere light and one sun from the upper left front cast one soft shadow. Tone mapping is off, so a lit top face shows its token's own colour. No tinted light, reflections, glow or bloom.
- **Colour:** units and their balconies read the status tokens, so a held unit reads at a distance; available units read `--model-glass`, a pale cool glazing; the frame reads `--model-structure` and the podium `--model-podium`; the site reads the landscape tokens (`--model-plinth`, `-ground`, `-paving`, `-stone`, `-road`, `-lane`, `-lawn`, `-water`, `-foliage`, `-track`, `-neighbour`, `-band`, `-trunk`), all muted below the status tones; the light reads `--model-sky` and `--model-sky-ground`. In dark mode the model turns to a night model with dark structure, so white SPA Signed units stand out. With a filter on, the units it does not light and all structure turn see-through and take no clicks, and the lit units draw over them. Hover outlines in `text/muted`; selection is a surface ring inside a `text/primary` ring.
- **Pointer model and motion:** nothing moves unless the viewer moves it. The scene renders on demand, never in a loop, and redraws after a lost GPU context returns. Left-drag orbits all the way round, between 0.01 and `Math.PI / 2 - 0.02` radians from overhead; right-drag and two-finger touch pan horizontally, clamped to the site's bounding box. On desktop (1024 px and wider) plain wheel zooms (0.7x to 8x) keeping the ground point under the pointer fixed; below 1024 px wheel zoom needs Ctrl or Meta so plain scroll still scrolls. The block presets reframe over `motion/base`, or at once under reduced motion. A data refresh never moves the camera.
- **Zoom stack:** each click is one step of 1.25x, within the wheel's limits.
- **Click goes inside first:** clicking a unit selects it and looks up its floor plan. When a plan returns, the camera flies into the unit's living room (or first room), and then the unit card appears. When no plan exists or the lookup fails, the view stays outside, frames that unit's block on the side the unit faces, and shows the unit card. Inside a unit, panning is off and a drag turns the view all the way round.
- **Labels:** a pill above each roof names its block. With a block framed, every fifth floor and the top floor are numbered up the corner that sits leftmost on screen, in Geist Mono. All labels are drawn in the DOM over the canvas, never as canvas text.
- **Access:** the canvas is hidden from assistive technology, with a line that points to the Grid, which stays the chart's accessible form. A click that ends a drag never selects.

### Upload Document

A drop zone (`v2/Drop Zone`, Default, Drag Over, Reading) with Choose A File as the one primary action, and the links Paste A Message Instead and Take A Photo. A lock caption names the matching scope. Beside it sits What Mortar Reads (document type to booking update). Below it, Recent Uploads with outcome pills.

| Result state          | What it shows                                                               |
| --------------------- | --------------------------------------------------------------------------- |
| Reading               | Three steps.                                                                |
| Updated Automatically | The booking update that was applied.                                        |
| Needs Your Check      | The proposal in a Suggestion Card. Nothing changes until a person confirms. |
| Could Not Match       | A picker for the booking.                                                   |

### Add Bookings

A sibling of Upload Document with the switch Upload A Sheet and Type Bookings In. The drop zone carries the template links. Beside it, What The Sheet Needs lists required and optional columns and Booking Settings. Below it, Recent Imports.

| State            | What it shows                                         |
| ---------------- | ----------------------------------------------------- |
| Review           | Row outcomes: Ready, To Fix, Warning, Already Booked. |
| Type Bookings In | The unsold-unit picker.                               |
| Added            | The result and Undo This Import.                      |

### Case

A Compact hero with the buyer's name, then the next-step card, the assigned team, the [Stage Tracker](#stage-tracker), the timeline, collapsed fact sections and a floating `v2/Case Pager`. The next-step card carries one primary button, then a secondary row.

### Forecast

- **Manager order:** the 30-day verified SPA rate first, then booked against expected, then What To Change (eligible now, with a sensitivity table), then the detailed reports collapsed.
- **Reports:** five booking-backed reports: Signing Outlook; Approved, Awaiting SPA; Where Bookings Are Waiting; Conversion And Turnaround; Lost Bookings. The choice lives in `?report=`, and an unknown value falls back to Signing Outlook.
- **Meaning:** estimates refer to signing by each booking's day-30 deadline, not the next calendar month. Recorded appointments are a separate fact, not promised signings. Show the report date, sample and access scope, distinguish missing evidence from zero, and call monetary totals booking value rather than revenue or guaranteed recoveries. An estimate is not a recorded signing, a booking value is not collected revenue, and a missing historical sample is not zero. No alternate-data runs, placeholder parameters or claims of proven business accuracy.
- **Accuracy and cohort:** Signing Outlook's How This Is Counted ends on the accuracy check: one sentence on what the method expected at the cut-off against what happened, the bands where it was over-confident, a four-row band table (Signing Chance, Bookings, Expected, Happened) and "Simulated history; not measured on real bookings." No Brier score. Conversion And Turnaround opens on the intake dates (Booked From, Booked To) and a stacked bar of what happened to those bookings. On a Sales Admin's view figures say "of your bookings"; on a Loan or Legal view, which drops a booking as it signs, the cohort figure reads "Not shown here" with the reason.
- **Tables:** the read-only table pattern, with the paging bar.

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

The public pages (Landing, Footer, Sign-In) copy an earlier project, Perch: its structure, DOM organization, timings, and breakpoints (720px and 900px), re-skinned entirely with Mortar tokens. They are not part of the v2 revamp and keep the values in [Public Page Tokens](#public-page-tokens). The footer's inheritance is now typographic and dimensional only: its reveal mechanics were dropped for a static block, as [Footer](#footer) sets out.

- **Mortar geometry:** 6px radius for controls and cards instead of Perch's 999px pills; 1px hairlines instead of Perch's 3px outlines.
- **Geist typography:** Perch's italic serif specimen lines become 14px Geist Regular in `--muted-foreground`. No serif or italic is loaded on a public page.
- **Gradients:** One, and only here. The landing's chromatic panel is the single sanctioned gradient on a public page. `/faq` and `/sign-in` do not use one. The app shell's only gradient is the hero image scrim.
- **Routes:**
  - `/`: Public landing page.
  - `/faq`: Public FAQ page inside the public shell, with the site footer.
  - `/sign-in`: Bare sign-in page (no footer, no sidebar, no top bar).
  - `/app`: Redirects to the active persona's home desk.
  - App routes (`/chase`, `/bookings`, `/forecast`): Mount the sidebar inside the shell.
- **Public footer:** A static footer closes `/` and `/faq`, on ground `--footer` with a 1px `--border` top hairline. It is mounted nowhere else, not on the desks, not on `/app`, not on the 404, not on `/sign-in`, and no layout reserves height for it.
- **Authentication theatre:** There is no real backend authentication. Sign-in presents disabled email and password inputs, a permanently dead "Sign In" button, a "Signing In As" persona selector (Sales Admin, Loan Admin, Legal Admin), and a live "Sign In As Guest" button. Clicking the live button stores the persona in `localStorage` key `mortar.persona` and navigates to that role's home. A "Sign out" item in the app's profile menu navigates back to `/sign-in` and clears nothing from storage.

### Public Page Tokens

The public pages read the token set that predates v2, defined in `:root` and `.dark` in `globals.css`. Components in the app shell never read these tokens.

#### Public Page Type

Geist for prose and controls, Geist Mono for codes and IDs, loaded with `font-display: swap`. No third family.

| Style           | Family And Weight | Size / Line | Tracking | Use                                        |
| --------------- | ----------------- | ----------- | -------- | ------------------------------------------ |
| Display/Page    | Geist SemiBold    | 24 / 32     | -2%      | Page titles                                |
| Display/Figure  | Geist SemiBold    | 30 / 36     | -3%      | Figures                                    |
| Heading/Section | Geist SemiBold    | 16 / 24     | -1%      | Card and section titles                    |
| Body/Default    | Geist Regular     | 14 / 20     | 0        | Default text                               |
| Body/Small      | Geist Regular     | 13 / 18     | 0        | Secondary text, captions                   |
| Label/Default   | Geist Medium      | 14 / 20     | 0        | Buttons, tabs                              |
| Label/Small     | Geist Medium      | 12 / 16     | 0        | Status pills, field labels                 |
| Eyebrow         | Geist SemiBold    | 11 / 14     | +8%      | UPPER case column headers                  |
| Mono/Data       | Geist Mono Medium | 13 / 18     | 0        | Unit codes, booking IDs, reference numbers |

Three steps on the landing sit outside the scale, and nowhere else may use them. The hero display line ("Booked Is Not Sold. Signed Is.") is Geist SemiBold `clamp(2.25rem, 5.4vw, 3.75rem)`, line-height `1.04`, tracking `-0.035em`. It takes no width cap because the break is set by hand: an explicit `<br />` after "Booked Is Not Sold." holds the two sentences on two lines at every width. The lead line under it is 17 / 27 in `--muted-foreground`, capped at 52ch. The header wordmark is 15px Geist SemiBold at `-0.01em`.

#### Public Page Colour

| Token                   | Light     | Dark      |
| ----------------------- | --------- | --------- |
| `--background`          | `#FFFFFF` | `#0A0A0A` |
| `--card`                | `#FFFFFF` | `#141414` |
| `--foreground`          | `#0A0A0A` | `#FAFAFA` |
| `--muted-foreground`    | `#6B6B6B` | `#A1A1A1` |
| `--primary`             | `#0A0A0A` | `#FAFAFA` |
| `--primary-foreground`  | `#FFFFFF` | `#0A0A0A` |
| `--border`              | `#D8D8D8` | `#262626` |
| `--input`               | `#C9C9C9` | `#3A3A3A` |
| `--ring`                | `#0A0A0A` | `#FAFAFA` |
| `--selected`            | `#F5F5F5` | `#1F1F1F` |
| `--disabled`            | `#F5F5F5` | `#1C1C1C` |
| `--disabled-foreground` | `#8A8A8A` | `#A3A3A3` |
| `--footer`              | `#FFFFFF` | `#141414` |

The sample ledger's status pills read the six `--status-*` tones of the same set: `positive` fg `#1F4D35` / `#A7D8BC`, bg `#EEF4F0` / `#12251B`; `warning` fg `#6B4E16` / `#E8CE8A`, bg `#F8F4E9` / `#2A2113`; `danger` fg `#7A2230` / `#E9A8B0`, bg `#FAEEF0` / `#2B141A`; `info` fg `#1E3A5F` / `#AEC8E8`, bg `#EEF2F8` / `#141E2B`; `neutral` fg `#525252` / `#D4D4D4`, bg `#F5F5F5` / `#1C1C1C`; `signed` fg `#FFFFFF` / `#0A0A0A`, bg `#0A0A0A` / `#FAFAFA` (Light / Dark).

#### Landing Panel Tokens

Six tokens exist solely to paint `.land-panel`, the chromatic gradient panel on the public landing. They are defined in `:root` and `.dark` and are read by `LandingPage.css` only:

| Token               | Light         | Dark         | Role                                  |
| ------------------- | ------------- | ------------ | ------------------------------------- |
| `--land-hue-a`      | `118 106 246` | `96 86 200`  | Top-left wash, drawn at 0.62 alpha    |
| `--land-hue-b`      | `52 184 243`  | `42 148 196` | Top-right wash, drawn at 0.55 alpha   |
| `--land-hue-c`      | `48 208 168`  | `38 166 134` | Bottom-right wash, drawn at 0.5 alpha |
| `--land-hue-d`      | `252 182 88`  | `200 146 70` | Bottom-left wash, drawn at 0.42 alpha |
| `--land-hue-veil`   | `236 232 255` | `40 44 60`   | Centre veil, drawn at 0.45 alpha      |
| `--land-panel-base` | `#E4E9F4`     | `#12161F`    | Flat base the five washes sit on      |

The five hue tokens hold space-separated RGB channels rather than a hex value, so the panel can vary the alpha per wash with `rgb(var(--land-hue-a) / 0.62)`. `--land-panel-base` is a flat hex because nothing varies its alpha. The dark values are pulled down so the panel reads as a lit surface on the ink ground rather than as glare.

#### Public Page Radius And Shadow

- **Radius:** `--radius-md` 6px for controls and cards, `--radius-sm` 4px for pills and checkboxes, `--radius-2xl` 11.2px for the landing's sample ledger card and its three feature cards, and `--radius-3xl` 22.4px for the landing's chromatic panel.
- **Card shadow:** `--shadow-card` is `0 1px 2px color-mix(in oklab, var(--color-ink-950) 5%, transparent), 0 6px 16px -4px color-mix(in oklab, var(--color-ink-950) 8%, transparent)`, over a 1px `--card-border` (`color-mix(in oklab, var(--color-ink-950) 6%, transparent)`). The landing's three feature cards use the same two-layer shadow, declared in `LandingPage.css`.
- **Focus ring:** 2px solid `--ring` with a 2px offset in `--background`, on keyboard navigation only.

### Landing

The landing runs full width in four stacked blocks, header row, centred claim, chromatic panel, three feature cards, on the `--background` ground, sharing one gutter: 24px below 720px, 48px at 720px and above. There is no centred fixed column, no background layer behind the page, and no video anywhere.

**Header Row:** 64px tall, a 1px `--border` bottom hairline, holding the 26px Mortar joinery mark, the "Mortar" wordmark (15px Geist SemiBold, `-0.01em`), and the theme switch pushed to the right edge by `margin-left: auto`. The theme switch is a `Secondary` icon button and the only control in the row. The header carries no call to action, which is what leaves the hero button as the page's single Primary.

**Claim:** Centred, 72px of top padding below 720px and 96px above. The `h1` display line, then the lead line 20px under it, then the Primary button 28px under that. The button is the page's one Primary and its only link, and it goes to `/sign-in`. There is no eyebrow above the `h1`. Type steps for all three are in [Public Page Type](#public-page-type).

**Chromatic Panel:** `.land-panel`, inset in the page gutter 56px under the claim (64px above 720px), with 28px of padding (68px above 720px) and a `--radius-3xl` 22.4px corner. Its ground is four radial hue washes plus a centre veil over `--land-panel-base`, drawn from the tokens in [Landing Panel Tokens](#landing-panel-tokens). This is the only gradient and the only chromatic surface on a public page, and its padding is what makes the card inside read as inset rather than stacked.

**Sample Ledger:** A `<figure>` on the panel, `--card` ground, `--radius-2xl` 11.2px, clipped with `overflow: hidden`, edged with a 1px border in `color-mix(in oklab, var(--color-ink-950) 6%, transparent)` because a `--border` hairline would be lost against the colour under it. A caption row carries "Bookings" in 13px SemiBold with the counts beside it in `--muted-foreground`; the table beneath uses the standard ledger metrics: `Eyebrow` column headers, 44px rows, `Body/Default` cells, `Mono/Data` for booking and unit codes, and StatusPills for stage, evidence and risk. A stalled row's age is set in `--status-danger-fg` at weight 500, because on that row the age is the warning. Below 900px the ledger scrolls horizontally rather than crushing its columns (table `min-width: 860px`); the panel keeps its padding throughout.

**The Ledger Is Illustrative:** Its five rows are fixed copy in the component, never fetched, and they are not a reading of the real book. A `sr-only` `<figcaption>` says so: "An example of the Bookings desk. These figures are illustrative.", so assistive technology hears the disclaimer that the sighted reader infers from the marketing context. Do not wire this table to live data, and do not drop the figcaption.

**Feature Cards:** `.land-desk`, appended directly under the panel with no rule between them, sharing the panel's gutter and the panel's rhythm: a 16px gap and 16px of separation below 720px, 24px above. One column below 720px, three above. Each card is a white `--card` surface with a `--radius-2xl` corner, a 1px border in `color-mix(in oklab, var(--color-ink-950) 5%, transparent)`, and the two-layer shadow in [Public Page Radius And Shadow](#public-page-radius-and-shadow). They carry a `Heading/Section` title and body copy in `--muted-foreground`, and no colour at all; the panel above them is where the colour is spent.

**Scroll:** The landing leads with a full viewport and continues below it. It is no longer a single screen; the claim fills the first viewport, and the panel and the cards are scrolled to. The page column ends with 72px of bottom padding (76px above 720px), after which the footer's top hairline closes the document.

Landing content copy binds to the following specification:

| Slot              | Copy                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Header wordmark   | Mortar (beside the 26px joinery mark; the header carries no call to action)                                                 |
| Display line      | Booked Is Not Sold. `<br />` Signed Is. (the break is explicit, not a width cap)                                            |
| Lead line         | The AI operations layer that names the blocker on every stuck booking. (a full sentence, so sentence case with a full stop) |
| Call to action    | Open Mortar (the page's one Primary button and its only link, to `/sign-in`)                                                |
| Ledger caption    | Bookings: 148 live · 19 stalled · 5 signed this month                                                                       |
| Ledger figcaption | An example of the Bookings desk. These figures are illustrative. (`sr-only`)                                                |
| Desk: Today       | Every stuck booking, the blocker in plain words, and who to chase today.                                                    |
| Desk: Bookings    | Each unit from booking to SPA, with the days it has sat in every stage.                                                     |
| Desk: Forecast    | The SPAs you can bank on, not the bookings you hope will convert.                                                           |

Footer copy is specified in [Footer](#footer) rather than here, so the two cannot drift.

The three desk blurbs are body copy written as complete sentences, so they take sentence case under the carve-out in [Text Case](#text-case); their card titles stay Title Case.

### Footer

The footer closes the two public pages, `/` and `/faq`, and nothing else. It is a plain block at the end of the document: no fixed positioning, no layering, no reserved height, and no scroll or focus handling. The app desks, `/app`, the 404 and `/sign-in` render without it. `PublicShell` is the layout route that mounts it, and the footer emits its own `<footer>` element, so it is the page's `contentinfo` landmark.

- **Ground and seam:** `--footer` is `paper/0` `#FFFFFF` in light, the same white as the page, and `ink/900` `#141414` in dark, a step up from the `#0A0A0A` page so the closing block still reads as its own surface. In light the seam is carried entirely by a 1px `--border` top hairline on the footer element (`border-t border-border`); in dark the hairline and the lift carry it together.
- **Gutter:** Full width on the landing's gutter, 24px of horizontal padding below 720px, 48px at 720px and above, so the footer's brand lockup sits on the same vertical line as the wordmark in the header above it. No centred column, and nothing is pinned to the viewport edge.
- **Layout:** One column below 720px, stacked in source order on a 40px gap, with 48px of block padding. At 720px and above, four columns, the brand column at `1.5fr`, the three link columns at `1fr` each, on a 32px gap with 64px of block padding.
- **Brand column:** A link to `/` with `aria-label="Mortar home"` holding the 28px Mortar joinery mark and the "Mortar" wordmark in 16px Geist SemiBold, then the line "A Booking Is A Promise. The Signed SPA Is The Sale." in `Body/Default` `--muted-foreground`, capped at 40ch.
- **Link columns:** Three groups, each a `<nav>` labelled by its title. The title is 14px Geist SemiBold in `--foreground`, Title Case: not an `Eyebrow`, because uppercase is reserved for that one style, and not a heading element, because an `<h2>` here would inject "Product", "Company" and "Code" into the FAQ's question outline. Links are `Body/Default` `--muted-foreground` on a 24px row, which is also the WCAG 2.5.8 target height, going `--foreground` on hover across `--motion-fast`; keyboard focus is carried by the standard ring. Every destination is real: there is no Changelog and no Status.
  - Product: "Today" (`/chase`), "Bookings" (`/bookings`), "Forecast" (`/forecast`).
  - Company: "FAQ" (`/faq`), "Dashboard" (`/app`), "Design" (Figma, new tab).
  - Code: "GitHub" (GitHub, new tab).
- **Bottom bar:** 48px below the columns, a second 1px `--border` hairline, then a 24px-padded row in `Body/Small` `--muted-foreground`: "© <year> Mortar" on the left and "Internal Tool · Simulated Data" on the right, the year taken from the system clock. The two stack to the left below 720px.

### Sign-In

`/sign-in` is mounted completely bare without the public shell, top bar, sidebar, or footer.

- **Responsive grid:** Below 900px, a single centered column (`max-width: 520px`). At 900px and above, a two-pane grid (`minmax(420px, 1fr) 1fr`): left form pane and right hero illustration pane.
- **Left pane (form):**
  - Back link: `← Mortar` linking to `/` in Label/Small `--muted-foreground`.
  - Heading: "Sign In" in `Display/Page` (Geist SemiBold 24/32).
  - Email field: Disabled text input (`type="email"`, placeholder `you@example.com`, background `--disabled`, cursor `not-allowed`).
  - Password field: Disabled password input (placeholder `Your password`, background `--disabled`, cursor `not-allowed`).
  - "Keep Me Signed In" checkbox: Checkbox component with 4px corner radius. Ticks visually on click, but persists no state.
  - Dead button: "Sign In" (permanently disabled, 1px `--input` border, background transparent, text `--disabled-foreground`, cursor `not-allowed`).
  - Profile picker: a "Sign In As" select listing the five demo profiles as name and role (Nurul Aina · Sales Admin, Farah Izzati · Sales Admin, Tan Mei Ling · Loan Admin, Arvind Raj · Legal Admin, Robert Khoo · Manager). A muted line under it names the access: "Access to your assigned cases only." or, for the Manager, "Access to all cases."
  - Live button: "Sign In As Guest" (full width, 36px high, corner radius 6px, background `--primary`, text `--primary-foreground`). On click, stores the selected profile under `localStorage` key `mortar.profile` (its persona still under `mortar.persona`) and navigates immediately to that persona's home route.
- **Right pane (hero plate):** Hidden below 900px. Displays a decorative SVG plate featuring Mortar's joinery mark in `--foreground` and `--muted-foreground` on a `--selected` ground.
- **Sign out flow:** Sign Out in the profile menu navigates to `/sign-in` and clears nothing from `localStorage`. The profile persists so signing back in returns to the previous working desk.

## Acceptance

A screen or component ships when all fifteen criteria hold across both light and dark modes:

1.  **No raw hex values:** No hex color value exists outside `globals.css`; components read semantic CSS tokens exclusively.
2.  **Zero native controls:** No native `<select>`, `<input type="date">`, `<input type="file">`, `title` tooltips, browser dialogs, or default OS scrollbars appear anywhere.
3.  **Explicit status wording:** Every status indication displays an explicit text label; no state relies on color alone.
4.  **Accessible contrast and focus:** All text meets or exceeds WCAG AA 4.5:1 contrast in both light and dark modes, including the Meta line over a hero image, except the white label on the Accent action (`#FFFFFF` on `#FD754D`, 2.68:1). Every interactive control displays the 2px focus ring with 2px offset on keyboard navigation.
5.  **Tabular numerals:** All monetary figures and elapsed day counters are right-aligned in tables and rendered with tabular numerals.
6.  **Single primary action:** A view offers one Primary action, not one Primary button. Where a list repeats that same action per row or card, every item renders it Primary; what never appears is a second, different Primary action on the same view, or a list that fills the first item and leaves the rest secondary.
7.  **Fixed window:** Verified at 1440 x 900 and 1280 x 720: the window never scrolls, only the inside of the content shell does, and nothing scrolls sideways. Cleanly usable down to 1024px.
8.  **Dual-mode verification:** Every view is inspected and verified in both light mode and dark mode before completion.
9.  **Landing leads with a viewport:** The landing's claim fills the first viewport, and the page continues below it: the chromatic panel, the three feature cards, then the footer at the document floor. The page is expected to scroll.
10. **Footer scope:** The footer appears on `/` and `/faq` only, as a static block at the end of the document. No desk, redirect, 404 or sign-in route renders it, and no layout reserves height for it.
11. **Bare sign-in:** The sign-in route renders bare within the viewport, displaying no footer, no sidebar, and no top bar chrome.
12. **Title Case:** Headings, subheadings, lead lines under titles, empty-state text, card titles, button labels, form labels, menu items and footer text are Title Case, capitalising every word including short ones (A, And, To, The); acronyms (SPA, RM, FAQ) stay in capitals; data values, placeholders, aria-labels and full-sentence toasts or tooltips keep their own case. A lead line written as a complete sentence is the carve-out: it takes sentence case and a full stop, as [Text Case](#text-case) sets out.
13. **Materials hold:** Cards are opaque `bg/surface` with `v2/Shadow/Card` and no outline or coloured edge strip. Only floating things are glass. Menus, dialogs and the Ask Mortar AI modal are opaque.
14. **Plain language:** Every visible string, tooltip, toast and `aria-label` reads in the words a sales, loan or legal officer uses. No cache state, snapshot, seed, score, interval, model name or component name appears anywhere on screen, per [Plain Language](#plain-language).
15. **Reduced motion:** Under `prefers-reduced-motion: reduce`, every move is a fade of 120 ms or less and no loop runs.

## Do And Do Not

### Do

- **Do** read all colours, radii, spacing and durations from the tokens in this document, never raw values.
- **Do** pair every status colour with an explicit, visible status word.
- **Do** keep table rows at `size/row` and controls at `size/control`.
- **Do** format all currency with tabular numerals, thousands separators and the `RM` prefix without sen.
- **Do** verify contrast against the 4.5:1 WCAG AA floor in both light and dark modes before committing.
- **Do** route all user confirmation flows through restyled Dialog components.
- **Do** put every Mortar AI suggestion in a Suggestion Card, and leave the change to a person.
- **Do** keep the landing's sample ledger fixed, illustrative copy with its `sr-only` figcaption saying so; it is never wired to live data.

### Do Not

- **Do not** use glass anywhere except the floating things listed in [Materials](#materials), and never on a menu, dialog or the Ask Mortar AI modal. No gradient in the app shell except the hero image scrim. The landing's chromatic panel is the one gradient on a public page and no desk may reference its tokens.
- **Do not** run a coloured strip, bar, rule or accent edge along any border of a card, stat card or panel. Urgency, risk and status are carried by the pill and its word.
- **Do not** use coral for anything but the Accent button, the active nav icon and selected bars, or red for anything but danger and irreversible actions. Role colours stay on the Role Badge and the avatar tint.
- **Do not** put software, statistics or data-pipeline vocabulary in a visible string, tooltip, toast or `aria-label`: cache states, snapshots, seeds, probabilities, scores, intervals, model names or component names. Industry terms (SPA, LO, RM, panel bank) stay, and so does Mortar AI, which is a named assistant the staff refer to; what goes is the machine state bolted to it.
- **Do not** apply colored background washes or zebra striping to table rows.
- **Do not** let the window scroll, or let the Overview bento scroll.
- **Do not** animate anything but position, size, opacity and colour, count a figure up, or animate a scrim's blur radius in code.
- **Do not** add a per-row action button to a table. Actions live on the Selection Island.
- **Do not** use emoji as icons, or import a secondary icon set beyond Lucide.
- **Do not** load a fourth typeface family in the app, or style text outside the approved styles.
- **Do not** invoke native `window.alert()`, `window.confirm()`, or `window.prompt()`.
- **Do not** render native `<select>`, `<input type="date">`, or `<input type="file">` elements as visible controls. The Drop Zone's hidden input is the documented exception; see [Native Controls](#native-controls).
- **Do not** place two different Primary actions on one view.
- **Do not** add a call to action to the landing header, or any second link to the landing page. The hero's "Open Mortar" is the page's only Primary and its only link.
- **Do not** reintroduce video, autoplay or a looping background to any surface in the product. The Building view renders on demand and moves only on input.
- **Do not** mount the footer outside `/` and `/faq`, or make any layout reserve height for it.

## See Also

- [Mortar Design System In Figma](https://www.figma.com/design/CTy3FDK15W2QLQmB3h5f1I/Mortar-Design-System?node-id=139-5): the public Figma file. Source of truth for token names, component variants, and layout specifications. Website v2 holds the approved app screens.
- [ADR 0031](/docs/decisions/0031-v2-soft-ledger-design-system.md): why the app shell moved to Soft Ledger.
- [Design Research Index](/docs/research/design/README.md): index of design sources and foundational studies.
- [Perch Landing Research](/docs/research/perch/landing.md): study of Perch's landing surface and its responsive breakpoints. Mortar's landing no longer copies Perch's background layer.
- [Perch Footer And Chrome Research](/docs/research/perch/footer.md): historical record only. It documents the fixed reveal footer and its keyboard focus handling, both of which Mortar has since dropped for a static footer.
- [Perch Sign-In Research](/docs/research/perch/auth.md): two-pane layout, guest sign-in flow, and simulated authentication.
- [Landing Video Pipeline](/docs/research/design/video/video-pipeline.md): historical record only. The landing no longer ships a hero film; this page keeps the Gemini generation, watermark removal and encoding procedure for the superseded clip.
- [House Markdown Style Guide](/docs/agents/markdown-style.md): rules for ATX headings, line limits, and table formatting.
- [Mortar Project Guidelines](/AGENTS.md): engineering conventions and Bun workspace scripts.
- [Mortar Agent Notes](/docs/agents/notes.md): developer architecture and agent implementation notes.
