# Landing And Sign-In Revamp (#437)

Spec for rebuilding the public landing (`/`) and sign-in (`/sign-in`) on the v2 Soft Ledger tokens: cinematic, smooth, low verbosity, strong visual storytelling, in the manner of modern enterprise SaaS. Owner: Orchestrator A. Refs #437, #270. Starts after #436 merges.

Contents:

1.  [Rules For Every Worker](#rules-for-every-worker)
1.  [Sources](#sources)
1.  [Research Notes](#research-notes)
1.  [Findings That Shape The Plan](#findings-that-shape-the-plan)
1.  [Art Direction](#art-direction)
1.  [Landing](#landing)
1.  [Motion](#motion)
1.  [Sign-In](#sign-in)
1.  [Footer And FAQ](#footer-and-faq)
1.  [Files](#files)
1.  [Work Split And Dispatch](#work-split-and-dispatch)
1.  [Acceptance](#acceptance)
1.  [Risks And Cut List](#risks-and-cut-list)

## Rules For Every Worker

- Lead decision (12 Dec): drop the disabled email and password fields; keep the five-profile list keyboard-accessible; update DESIGN.md and ADRs in the same change set.

- Branch from `revamp`; one PR per chunk into `revamp`, squash, on a green required check. Merge the latest `revamp` in and run `bun run verify` before handing back.
- Figma has no Website v2 frame for `/` or `/sign-in`, so this spec is the design source; `docs/DESIGN.md` Public Pages is rewritten to match the build (W4).
- Sign-in logic is unchanged: the chosen `DEMO_PROFILES` entry goes through `setProfile`, then `navigate` to the persona home. Storage keys `mortar.profile` and `mortar.persona` unchanged.
- No em dash, no emoji, anywhere. Synthetic data only. Every figure is illustrative and says so to assistive tech. Never write "simulated" or "synthetic" in page copy (tests assert it); say "illustrative" or "sample".
- No fake testimonials, customer logos, partnerships or award claims.
- `prefers-reduced-motion: reduce`: final states immediately, no scrub, no smooth scroll, GSAP never loads.
- Test floor (`scripts/floor-guard.ts`): no test file deleted; each test file keeps at least its current `expect(` count. Count with `grep -c 'expect(' <file>` before pushing.
- Dependencies: Bun 1.4.2 only, commit `bun.lock`, frozen lockfile. Only `gsap@3.15.1` is added. No Lenis, no Locomotive, no `@gsap/react`.
- Keep any `data-tour` anchor you find.
- Skills mixed into this spec: build-awwwards-quality-sites (hero as authored moment, GSAP intro, static first frame, honest assets, validation list), design-taste-frontend and impeccable (no slop: no icon three-ups, no gradient blobs, no identical card grids, no eyebrow on every section, contrast floors), ui-ux-pro-max (enterprise SaaS hierarchy), emil-design-eng and review-animations (motion feel, interruptibility, reduced motion).

## Sources

- Issue #437 and the owner request on #270.
- `docs/DESIGN.md`: Typeface, Colour, Spacing, Radius, Imagery, Motion, Public Pages.
- Current code: `frontend/src/pages/{LandingPage,SignInPage,FaqPage}.tsx`, `LandingPage.css`, `components/landing/*`, `components/layout/{SiteShell,AppFooter}.tsx`, `globals.css`, `index.html`.
- Research notes (13 sites, screenshots, raw CSS): `/tmp/claude-1000/s/859970018046/scratchpad/437/research.md`. The synthesis is copied below.

### Baseline (live, 157efaa, Lighthouse 12)

| Page | Perf mobile | Perf desktop | A11y | LCP mobile | CLS | Weight |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 83 | 99 | 100 | 3.5 s | 0.019 | 988 KiB |
| `/sign-in` | 83 | 99 | 100 | 3.6 s | 0.001 | 517 KiB |

## Research Notes

From 13 enterprise SaaS pages (Linear, Vercel, Stripe, Ramp, Mercury, Attio, Retool, Raycast, Resend, Clay, Rippling, Plain, and the Awwwards software winner Ethiack). Awwwards' SaaS list is stale and Godly's SaaS page no longer exists, so the live pages are the evidence. Scroll behaviour was inferred from CSS, not watched.

1. Headlines run 2 to 5 words, median 4. One subline of 17 to 26 words, or none.
2. Nine of 12 heroes carry one filled and one quiet action.
3. Either real product UI starts at y 545 to 585 of 900 and is cut by the fold, or one owned object carries the hero (Vercel's prism, Resend's cube, Stripe's ribbon). The object returns on sign-in and 404.
4. Product demos are scripted with specific made-up records; Attio's agent reply ("stalled in Legal 5d") is the model.
5. 5 to 8 sections, 10 to 35 words per block, a named path (Linear: Intake, Plan, Build, Review), ending on the hero line again.
6. Ease-out curves such as `(.16,1,.3,1)`; UI transitions 110 to 400 ms; Linear's staged intro takes about 2.8 s.
7. Pinning with CSS sticky and native scroll; JS scroll-jacking is rare.
8. 11 of 12 handle reduced motion. Hero video weighs 0.35 to 1.9 MB on the leaders.
9. Sign-in is a split screen: form or chooser on the left, the owned object on the right, 60 to 80 words.
10. Anti-patterns: icon three-up grids, unbranded gradient blobs, placeholder data, the same fade-up on every block, inflated copy.

## Findings That Shape The Plan

1. **DESIGN.md Public Pages is stale against the code** (it describes a chromatic panel and three cards; the code has a drawer stack, a fixed reveal footer and an "Open Mortar" bar button). Public Pages gets a full rewrite.
2. **`frontend/public/landing/*.webp` show v1 UI** with copy that breaks today's Plain Language rules, and `Shot.tsx` downloads both themes (about 446 of 988 KiB). Drop every screenshot; build the product moments from live v2 components (`StatusPill`, `SuggestionCard` in `components/v2/Card.tsx`, `AvatarPhoto` and `RoleBadge` in `components/people/StaffIdentity.tsx`).
3. **"Simulated" is banned in copy.** `FaqPage.test.tsx`, `SiteShell.test.tsx` and the landing test assert it. Use "illustrative" or "sample".
4. **Text Case:** headings, buttons, labels, chips in Title Case; a lead line that is a full sentence in sentence case with a full stop.
5. **Geist is still the body font:** `--font-body` and `--font-heading` (`globals.css` 55-56) are Geist, so toasts and the 404 inherit it. Repoint both to Inter before Geist leaves `index.html`.
6. **No route-level code splitting exists.** GSAP must load through a dynamic `import()` inside landing-only code.
7. **Current `expect(` floors:** `LandingPage.test.tsx` 28, `SignInPage.test.tsx` 13, `FaqPage.test.tsx` 20, `SiteShell.test.tsx` 26. Keep `components/layout/__tests__/useCanvasGlow.test.tsx`. No tests exist under `components/landing/`.
8. **GSAP 3.15.1** (4 Nov 2026) is past the cooldown; 4.0 is beta, do not use it. Its licence is GreenSock's standard no-charge licence, not OSI; the ADR says so.
9. **jsdom has no `matchMedia`:** the motion hook treats it as "no motion" and never imports GSAP, so tests see final states.
10. **Next ADR number is 0036** (0032 is retired). `scripts/decision-records.test.ts` checks the index row.

## Art Direction

**Thesis: the tower lights up as bookings sign.** One slender residential tower is the owned object. Each unit is a cell: booked cells sit pale, signed cells turn solid ink (the `SPA Signed` pill's solid, the only solid pill in v2). The page moves from a light hero to an ink close.

| Form | Where | Build |
| --- | --- | --- |
| Soft-focus photograph of one tower on a plain field, in the v2 Hero Image family | Landing hero, close band | fal stills (see [Assets](#assets)) |
| The cell tower, 14 floors by 6 units | Landing story, sign-in right pane | `components/landing/tower/Tower.tsx` (DOM grid on tokens) |
| Unit `A-12-03` | The story follows it from stuck to signed | A cell plus the case card |

Never show the photo and the cell tower in one viewport.

### Palette (v2 tokens only)

| Role | Token |
| --- | --- |
| Page ground | `bg/canvas` |
| Section shells (hero frame, story stage, sign-in pane) | `bg/shell`, `radius/xl`, `v2/Shadow/Shell` |
| Cards | `bg/surface`, `radius/lg`, `v2/Shadow/Card`, no outline |
| Headline, Primary | `text/primary`, `bg/primary` and `text/on-primary` |
| Lead, secondary | `text/secondary` |
| Cell states | Signed `status/signed/bg`; With Bank `status/info/bg`; Watch `status/warning/bg`; At Risk `status/danger/bg`; Booked `bg/surface` plus 1px `border/strong` |
| Mortar AI suggestion | the existing `SuggestionCard` (`bg/tint-lavender`) |
| Close band | `card/ink` |
| Floating bar and hero chips | `glass/float` with `v2/Glass/Float` |
| Coral `bg/accent` | Two uses only: the 2px ring on `A-12-03` in act 2, and the Accent "Open Mortar" on the ink close band |
| Role colours | Only on `RoleBadge` and avatar tint, never on cells |

The one public gradient is the hero legibility scrim, `linear-gradient(90deg, var(--v2-canvas) 0%, transparent 58%)`, from 768px up. The six `--land-hue-*` and `--land-panel-base` tokens are deleted.

### Type

Inter only, Geist Mono for codes. Geist leaves `index.html`; `--font-body` and `--font-heading` point at Inter.

| Slot | Style |
| --- | --- |
| Hero claim | Inter Regular `clamp(2.125rem, 0.9rem + 5.6vw, 6rem)`, line-height 1.02, tracking -0.05em, explicit `<br />` after "Booked Is Not Sold.", `text-wrap: balance`. At 390px sentence 1 stays on one line, else lower the min to 2rem. |
| Close claim (h2) | `clamp(2rem, 1rem + 4vw, 4rem)` |
| Section h2 | v2/Display/Page 34/40 |
| Act and desk titles (h3) | v2/Title/Card 17/24 Medium |
| Lead | v2/Lead 19/27 |
| Act and desk lines | v2/Body/M 15/22 |
| Step numerals | v2/Numeral Inter Light 15/20 |
| Hero chip figure | v2/Figure/M 30/34, tabular-nums |
| Chip labels, pills, legend | v2/Label/S 12/16 |
| Unit codes, floor numbers | v2/Mono/Data 13/18, v2/Mono/Small 12/16 |
| Wordmark | v2/Brand Inter Bold 17/22 |

The hero photo swaps per theme through `useResolvedTheme()` (`hooks/useTheme.tsx`), so only the active theme's image downloads.

## Landing

Visible prose about 110 words, plus about 30 words of product labels.

### Bar (`SiteShell`, W4)

Fixed, 64px: Mortar mark 24 and "Mortar" on the left, Secondary small "Open Mortar" on the right. Transparent over the hero; `glass/float` once the existing sentinel leaves view, fading over `motion/base`. No FAQ link (tested).

### Hero `[data-hero]`

- Frame inset 16px on `bg/canvas`, `radius/xl`, `overflow: clip`, height `calc(100dvh - 32px)`, min 560px, max 980px. Below 640px: inset 8px, `radius/lg`.
- Image `object-fit: cover`: wide crop `object-position: right center` from 768px, tall crop below.
- Claim block bottom-left, 64px in and 72px up, max-width 64%; below 768px at the top, `padding-top: 96px`, full width.
- Two glass chips bottom-right; below 640px in a row bottom-left.

| Slot | Copy |
| --- | --- |
| h1 | `Booked Is Not Sold.` `<br />` `Signed Is.` (the second span carries `[data-hero-sweep]`) |
| Lead | `Mortar names the blocker on every stuck booking.` |
| Primary, lg | `Open Mortar` to `/sign-in` |
| Ghost link, Lucide `ArrowDown` | `See How It Works` to `#story` (`scroll-margin-top: 64px`) |
| Chip 1 | `84` / `Units Booked` |
| Chip 2 | signed count from `towerCounts()` / `SPA Signed` |
| sr-only after the chips | `Illustrative figures for an example tower.` |
| Image | `alt=""` |

### Story `section#story[data-story]`

- **Desktop, 900px up:** a `bg/shell` stage, inset 16px, is the sticky child of a tall wrapper. Left 40%: h2 and a rail of three acts (every h3 and line always in the DOM). Right 60%: tower, case card, stage track.
- **Mobile, reduced motion, and before GSAP loads:** three stacked panels, each with numeral, h3, line and its own visual in final state.

| Slot | Copy |
| --- | --- |
| h2 | `From Booked To Signed` |
| Act 01 | `See Every Unit` / `Every booking in the tower, signed or still waiting.` |
| Act 02 | `Name The Blocker` / `Mortar AI says what is stuck and who moves next.` |
| Act 03 | `Sign The SPA` / `A person confirms each step. Then the unit is sold.` |
| Tower legend (words, never colour alone) | `SPA Signed` `With Bank` `Watch` `At Risk` `Booked` |
| Tower sr-only figcaption | `An example tower of 84 units, each booked, waiting on the bank or signed. These figures are illustrative.` |

**Case card** (`<figure>`, sr-only figcaption `An example case. These figures are illustrative.`):

- `A-12-03` in v2/Mono/Data, then `BK-9001 · Lim Wei Keat` in v2/Body/S muted (the demo data's BK-9001 buyer).
- Title `Bank Has Not Decided After 10 Working Days`.
- `StatusPill` info `With Bank` (`[data-case-status-from]`), crossfading in act 3 to `StatusPill` signed `SPA Signed` (`[data-case-status-to]`); beside it `12 Days With Bank`.
- `SuggestionCard` with `Call the banker for the decision date.` (one `<span data-word>` per word); the reason slot shows `AvatarPhoto` Tan Mei Ling 24 and `RoleBadge` loan.
- Confirm chip `[data-case-confirm]`: Lucide `Check` and `Confirmed By Mei Ling`.
- Stage track `[data-track]`: `Booked`, `With Bank`, `Loan Approved`, `SPA Signed`, with an ink fill line `[data-track-fill]`.

### Desks `[data-desks]`

h2 `One Record, Four Desks`. Four `bg/surface` cards (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`): `AvatarPhoto` 48 (`loading="lazy"`), name, `RoleBadge`, one line. Not links.

| Profile | Role | Line |
| --- | --- | --- |
| Nurul Aina | Sales Admin | `Chases buyers for documents.` |
| Tan Mei Ling | Loan Admin | `Keeps bank decisions moving.` |
| Arvind Raj | Legal Admin | `Gets the SPA signed.` |
| Robert Khoo | Manager | `Sees every stall and its owner.` |

### Close `[data-close]`

`card/ink` band, inset 16px, `radius/xl`, min-height 70vh, the tall dark tower photo on the right half (centred above on mobile). h2 repeats `Booked Is Not Sold.` `<br />` `Signed Is.` (`[data-close-sweep]` on the second sentence). Accent `Open Mortar` to `/sign-in`.

### Removed

How It Works (screenshots), Why Use Mortar, Pricing (waitlist), the landing FAQ accordion, the joint sketch, BackToTop, the scroll cue, the pointer bloom, the dotted hero. The FAQ stays reachable from the footer.

## Motion

### Engine

- **GSAP 3.15.1 core plus ScrollTrigger, on `/` only, loaded lazily.** `LandingPage` calls `useLandingMotion(rootRef)`, which returns early when `window.matchMedia` is missing or `(prefers-reduced-motion: reduce)` matches; otherwise it waits for `requestIdleCallback` (300ms `setTimeout` fallback) and runs `import('@/components/landing/motion/landingMotion')`. That module alone imports `gsap` and `gsap/ScrollTrigger`. A `cancelled` flag guards unmount and StrictMode.
- `startLandingMotion(root)` registers ScrollTrigger, builds everything inside one `gsap.matchMedia()` (`isDesktop: (min-width: 900px)`, `isMobile: (max-width: 899px)`, `reduce: (prefers-reduced-motion: reduce)`; if `reduce` turns on, revert), sets `root.dataset.motion = 'on'` only after the timelines exist, calls `ScrollTrigger.refresh()` after `document.fonts.ready` and the hero image `load`, and returns `() => { mm.revert(); delete root.dataset.motion }`.
- **No smooth-scroll engine.** This departs from build-awwwards-quality-sites on purpose (ADR 0036): the leaders avoid scroll-jacking, it breaks find-in-page, anchors, keyboard paging and assistive tech, and it fights sticky. The cinematic lag comes from `scrub: 0.8`.
- **Pinning is CSS `position: sticky`,** not ScrollTrigger `pin`. The tall wrapper height applies only under `[data-landing][data-motion='on']`; before that the stacked layout shows.
- **The hero intro is pure CSS,** so it never waits for GSAP or delays LCP.
- **Animated properties:** transform, opacity, `clip-path` on the sweep overlay, and a per-cell custom property `--signed` (0 to 1), turned into colour in CSS: `background: color-mix(in oklab, var(--v2-signed-bg) calc(var(--signed, 1) * 100%), var(--cell-base))`. The default 1 is the final state; no hex enters JS.

### Easing And Duration

| Name | Value | Use |
| --- | --- | --- |
| `motion/fast` 120ms, ease-out | v2 | Hover, press, rail colour |
| `motion/base` 200ms | v2 | Bar glass, sign-in highlight |
| `motion/stagger` 40ms | v2 | Desk cards, sign-in list (at most 6) |
| `--ease-cinematic` | `cubic-bezier(0.16, 1, 0.3, 1)` | Exception: hero intro and sweep; GSAP one-shots use `expo.out` |
| Long durations | 500 to 1800ms | Exception: hero intro only |
| Scrubbed timelines | `ease: 'none'`, `scrub: 0.8` | Story, hero exit |

### Per Section

| Section | Trigger | Choreography | Reduced motion |
| --- | --- | --- | --- |
| Hero intro (CSS) | Load | h1 painted at t0, never from opacity 0 (LCP). Image `scale(1.06)` to 1 over 1800ms, opacity stays 1. Lead, CTA, ghost: opacity 0 to 1 and `translateY(8px)` to 0 over 500ms at 150, 250, 300ms. Sweep 600 to 1500ms: "Signed Is." base span is `text/muted`; an `aria-hidden` `text/primary` overlay animates `clip-path: inset(0 100% 0 0)` to `inset(0 0 0 0)` over 900ms. Chips at 900ms rise 12px and fade over 400ms, 60ms apart. Base styles are the final state; keyframes declare only `from` with `fill-mode: both`. | The global reduced-motion block lands everything final at once |
| Hero exit (GSAP) | `[data-hero]` top top to bottom top, scrub 0.8 | Image `yPercent` 0 to 8, scale 1 to 1.04 (the one named parallax exception); claim opacity 1 to 0 over the first 60% | Static |
| Story desktop (GSAP) | `[data-story]` 400vh, top top to bottom bottom, scrub 0.8, labels act1 to act3 | 0-8%: h2 and rail in, step 01 active. Act 1 (8-34%): cells `--signed` 0 to 1 floor by floor bottom-up; bank, watch, risk tints fade in; at 30% stalled cells dip once (1, 0.6, 1). Act 2 (34-64%): step 02; tower `xPercent: -18`, scale 0.82; A-12-03 coral ring in; SVG leader line draws (`strokeDashoffset`); case card rises 24px and fades in; pills in; suggestion word by word (`[data-word]` opacity stagger). Act 3 (64-92%): step 03; confirm chip; track fill `scaleX` 0 to 1 (origin left), stops fill at 25% marks; on the last stop A-12-03 `--signed` 0 to 1 and a 6px light bar sweeps the cell; status pill crossfades. 92-100%: hold. Rail steps toggle `data-active` from timeline callbacks (colour, `motion/fast`). Stage sticky `top: 0`, `height: 100dvh`. | Three stacked panels, tower lit, A-12-03 signed, card and track complete |
| Story mobile (GSAP) | Each panel at `top 75%`, `once` | Same beats as one-shots: 900ms, 1200ms (word stagger 40ms), 900ms, `expo.out` | Same |
| Desks (GSAP) | `ScrollTrigger.batch('[data-desk]')`, `top 85%`, once | Opacity 0 to 1, y 8 to 0, 500ms, stagger 0.04 | Static |
| Close (GSAP) | `[data-close]` `top 70%`, once | Image scale 1.04 to 1 over 1200ms; replay the CSS sweep on `[data-close-sweep]` | Static |

No loops, no count-ups, no blur-in, no marquee.

### DOM Contract (W1 and W2 build against this)

- `main[data-landing]`; `data-motion="on"` set by W1 only.
- `[data-hero]`, `[data-hero-media]`, `[data-hero-claim]`, `[data-hero-sweep]` with sibling `[data-hero-sweep-ink][aria-hidden]`, `[data-hero-chip]`.
- `section#story[data-story]` with `[data-story-stage]`, `[data-story-rail] li[data-step="1|2|3"]`, `[data-act="1|2|3"]`.
- `[data-tower]` with `[data-cell][data-state][data-floor][data-unit]`, `[data-cell-focus]` on A-12-03, `svg[data-leader] path`.
- `[data-case-card]`, `[data-case-line] [data-word]`, `[data-case-confirm]`, `[data-case-status-from]`, `[data-case-status-to]`.
- `[data-track]`, `[data-track-fill]`, `[data-stop="1..4"]`.
- `[data-desks] [data-desk]`, `[data-close]`, `[data-close-sweep]`.

## Sign-In

### Layout

- **900px up:** grid `minmax(440px, 5fr) 7fr` on `bg/canvas`, `min-h-dvh`. Left: column `max-w-[440px]`, vertically centred, padding 64px. Right: a `bg/shell` pane (`radius/xl`, inset 16px, `v2/Shadow/Shell`) holding the cell tower and its word legend, `aria-hidden="true"`, nothing focusable.
- **Below 900px:** one column `max-w-[520px] px-6 pt-12 pb-16`; tower hidden.
- **Heights up to 720px:** compact cards (avatar 36, 56px rows) so 1024x600 needs no scroll.

### Left Pane

1. Back link to `/`, `aria-label="Mortar home"`: mark 20 and `Mortar`, v2/Label/M, `text/secondary` to `text/primary` on hover.
2. h1 `Choose A Desk` (v2/Display/Page).
3. `Demo profiles with sample data. No password needed.`
4. **Role chooser:** Radix `RadioGroup` (`radix-ui`), `aria-labelledby` the h1, `aria-describedby` the scope line. Five `RadioGroup.Item` cards (`bg/surface`, `radius/lg`, 72px): `AvatarPhoto` 48, name, `RoleBadge`, the desk line from [Desks](#desks-data-desks) (Farah Izzati takes the Sales Admin line). Accessible name from the name and role spans ("Arvind Raj Legal Admin"); description is the desk line. Selected: `v2/Shadow/Raised` and a 20px ink circle with Lucide `Check`, never colour alone. The stored profile is preselected (`useState(profile.id)`).
5. Scope line: `Access to your assigned cases only.` or, for the Manager, `Access to all cases.`
6. Primary, full width, lg: `Continue As {name}`, in a `<form onSubmit>` that calls `preventDefault`, then the unchanged `setProfile(selected)` and `navigate(PERSONAS.find(p => p.id === selected.persona)?.home ?? '/')`.

**Dropped:** the disabled email and password fields, the checkbox, the dead Sign In button, the Select and "Sign In As Guest".

### Tower Highlight

The tower reacts to the radio that is focused, hovered or checked, through illustrative `owner` data in `towerCells.ts`: a Sales Admin lights cells they own, Loan Admin lights `bank` cells, Legal Admin lights signed-pending cells, the Manager lights every watch and risk cell. Lit cells get a 2px `border/focus` outline, the rest dim to 0.35, over `motion/base`, CSS only. No GSAP on sign-in. Entry: left column children rise 8px with a 40ms stagger, CSS.

### Keyboard And Screen Reader

Tab: back link, radio group (one stop; arrows move and select), Continue. Enter submits. Standard 2px `border/focus` ring with 2px offset. Reading order: h1, line, radio group with description, five radios, scope line, button.

### Sign-In Tests (13 expects now, at least 19 after)

1. Offers the five profiles as one radio group named by the heading (6).
2. Preselects the stored profile: `mortar.profile` set to `legal-admin`, Arvind checked (2).
3. Signs in as the chosen profile and navigates to its home: Arvind, `Continue As Arvind Raj`, persona, profile, `/chase` (3).
4. Preserves the selected sales identity: Farah (2).
5. The continue button names the chosen person (2).
6. Asks for no email or password: no `Email` label, no `input[type=password]`, no disabled button (3).
7. The decorative tower is hidden from assistive tech (1).
8. Leads back home: `Mortar home` to `/` (1).

## Footer And FAQ

### Footer (`AppFooter.tsx`, `SiteShell.tsx`)

- A static block: delete the fixed positioning, the fold-over page column, the `--footer-h` ResizeObserver and the `focusin` jump.
- `bg-v2-canvas`, 1px `border-v2-hairline` top, Inter. Lockup in v2/Brand, the copyright under it (tested), the tagline in v2/Body/S `text/secondary`. Column titles v2/Label/M; links v2/Body/S `text/secondary` to `text/primary`, 24px rows.
- Link inventory and order unchanged (Product: Chase List, Bookings, Legal, Forecast; Company: FAQ, Dashboard, Design; Code: GitHub), off-site `target` and `rel` kept.
- Gutter matches the landing frame inset. Delete `SiteShell.css`; Tailwind v2 classes only.
- `SiteShell.test.tsx`: rename "lays the fixed footer under the opaque page column" to "closes the page with the footer after the page column"; 26 expects stay.

### FAQ (`FaqPage.tsx`)

- `bg-v2-canvas` (drop `app-canvas`), column `max-w-[760px]`, top padding `calc(64px + 56px)`.
- No eyebrow. h1 `Frequently Asked Questions` (v2/Display/Page). Lead `What Mortar is, who uses it and how to read it.` in `v2-lead`.
- Questions in one `bg/surface` card (`radius/lg`, `v2/Shadow/Card`) with `border-v2-hairline` dividers; h2 in v2/Title/Card, answers `v2-body` `text/secondary`.
- One copy change, "Why Is There No Real Sign-In?": `Because this is a prototype. The sign-in page lists named demo profiles with sample data: choose a desk and Mortar opens that role's home with a signed server session. Real accounts and single sign-on are on the production roadmap.`
- Other answers unchanged (tests pin them). Their stale wording goes to a follow-up issue.

## Files

### New

| File | Purpose |
| --- | --- |
| `components/landing/tower/towerCells.ts` | `TowerCell = { unit; floor; index; state: 'signed' \| 'bank' \| 'booked' \| 'watch' \| 'risk'; owner? }`, the fixed map below, `TOWER_CELLS`, `FOCUS_UNIT = 'A-12-03'`, `towerCounts()` |
| `components/landing/tower/Tower.tsx` | `{ size: 'stage' \| 'pane' \| 'panel'; lit?: (c) => boolean; className? }`. `aria-hidden` grid of `<span data-cell data-state data-floor data-unit>`, a floor column, a roof cap. Legend rendered by the parent. Cells: stage 40x24 gap 6; pane 32x20; panel 28x16. |
| `components/landing/tower/tower.css` | `--signed` colour-mix per state, lit and dim rules, the focus ring |
| `components/landing/{LandingHero,Story,StoryCaseCard,StageTrack,Desks,Closing}.tsx` | The sections |
| `components/landing/motion/useLandingMotion.ts` | Gate, idle, dynamic import, cleanup |
| `components/landing/motion/landingMotion.ts` | The only importer of `gsap` |
| `components/landing/landing.css` | Hero keyframes, `[data-motion='on']` layout, hero scrim, `--ease-cinematic`; under 220 lines |
| `components/sign-in/ProfileChooser.tsx` | The radio cards |
| `src/__tests__/gsapScope.test.ts` | Only `landingMotion.ts` imports `'gsap'`; `useLandingMotion.ts` reaches it only through `import(`; no page but `LandingPage.tsx` references `landing/motion` (3 or more expects) |
| Tower test (new file) | 84 cells, aria-hidden, focus unit present, counts from the map |
| `public/landing/hero-*.webp` | fal assets |
| `docs/decisions/0036-public-pages-gsap-scroll-story.md` | ADR |

Tower map, floor 14 first (S signed, B bank, K booked, W watch, R risk). Copy verbatim; derive every count from it. A-12-03 (floor 12, index 2) is `B`. Owners on bank and booked cells alternate Nurul Aina and Farah Izzati.

```text
F14 KKBKKK
F13 KBKWKS
F12 SBBKBW
F11 BSKBSK
F10 SBSWSB
F09 SSBSRS
F08 BSSKSB
F07 SSWSSB
F06 SBSSSK
F05 SSSRSS
F04 SWSSBS
F03 SSSSKS
F02 KSSSSS
F01 SSBSSS
```

### Changed

| File | Change |
| --- | --- |
| `frontend/package.json`, `bun.lock` | `cd frontend && bun add gsap@3.15.1 --exact` on Bun 1.4.2 |
| `frontend/index.html` | Fonts `family=Geist+Mono:wght@400;500&family=Inter:wght@300;400;500;700&display=swap`; `theme-color` `#EAEAEC` / `#0C0C0E` |
| `frontend/src/globals.css` | `--font-heading` and `--font-body` to `'Inter', ui-sans-serif, system-ui, sans-serif`; delete `--land-hue-*` and `--land-panel-base` (light and dark); delete `--radius-2xl` and `--radius-3xl` only if nothing reads them; leave `.app-canvas` and the glow |
| `pages/LandingPage.tsx` | `<main data-landing ref>` with Hero, Story, Desks, Closing; `useLandingMotion(ref)` |
| `pages/SignInPage.tsx` | [Sign-In](#sign-in) |
| `components/layout/{SiteShell,AppFooter}.tsx`, `pages/FaqPage.tsx` | [Footer And FAQ](#footer-and-faq) |
| `src/__tests__/typefaces.test.ts` | Header comment; add "loads Inter and Geist Mono and no Geist sans" (+2) |
| `src/__tests__/v2Classes.test.ts` | Empty `PUBLIC` (the public pages are v2 now) |
| Tests | `LandingPage.test.tsx`, `SignInPage.test.tsx` rewritten; one `SiteShell.test.tsx` title |

### Deleted

`pages/LandingPage.css`; `components/landing/{BackToTop,HowItWorks,LandingFaq,LedgerPlate,Pricing,Shot,WhyMortar}.tsx`; `components/layout/SiteShell.css`; the eight `public/landing/{chasecard,forecast,message,tasks}-{light,dark}.webp`. None is a test file.

### Assets

Two stills from fal are worth it; video is not (DESIGN.md forbids it, 0.35 to 1.9 MB per clip, LCP). Expect USD 3 to 10 for 30 to 60 candidates. Use the strongest photoreal fal text-to-image endpoint that takes a reference image, with `frontend/public/heroes/sales-chart.webp` as style reference. Export with `cwebp -q 70 -m 6 -metadata none`. Synthetic only: no real building, skyline, signage or people.

| File | Size | Budget | Use |
| --- | --- | --- | --- |
| `hero-wide-light-1920.webp` | 1920x960 | 70 KB | Hero from 1280px |
| `hero-wide-light-1280.webp` | 1280x640 | 40 KB | Hero 768 to 1279px (srcset) |
| `hero-wide-dark-1920.webp`, `-1280.webp` | same | same | Dark |
| `hero-tall-light-828.webp` | 828x1240 | 40 KB | Hero below 768px |
| `hero-tall-dark-828.webp` | 828x1240 | 40 KB | Dark hero below 768px; close band in both themes (lazy) |

**Wide light prompt (21:9):** Soft-focus photograph of a single slender modern residential tower, about 24 storeys with simple balconies, seen straight on from far away, standing in the right third of the frame and filling about 60 percent of the frame height. Plain pale warm grey colour field (close to #EAEAEC and #F3F3F5) with a faint warm coral dusk glow (close to #FD754D, very low intensity) behind the upper floors. A few windows on scattered floors softly lit warm. A small localised square patch of fine white halftone dots over the lit upper corner of the tower. Extremely shallow depth of field, gentle haze, matte, calm, minimal. The left two thirds of the frame is empty plain field. No other buildings, no skyline, no ground detail, no people, no text, no logos.

**Negative:** text, letters, signage, logo, watermark, people, cars, trees, other buildings, skyline, clouds, sun, lens flare, HDR, saturated purple or blue, glossy, 3D render look, border, frame, vignette.

**Wide dark:** the same with "plain near-black ink field (close to #0C0C0E) with a deep, low warm coral glow behind the upper floors; about one window in three lit warm amber, scattered across floors like units being signed; the rest of the facade dark".

**Tall (2:3):** the same subject, "tower centred horizontally in the lower 55 percent of the frame; the upper 45 percent is empty plain field for a headline".

**Checks:** the text area gives `text/primary` 7:1 and `text/secondary` 4.5:1 or better in the browser; no artefacts at 1920px; every file within budget. **Fallback:** crop `heroes/sales-chart(-dark).webp` with `object-position: 70% center`.

### CSS Strategy

Tailwind v2 classes for layout, tokens, type and states (the emptied `PUBLIC` list makes `v2Classes.test.ts` enforce them). Only `landing.css` and `tower.css` for keyframes, the `--signed` mix, the `[data-motion]` layout and reduced-motion overrides; token vars only, no raw hex.

### ADR And Docs (W4, last)

- **ADR 0036**, "The public pages use the v2 tokens and Inter, and the landing alone runs a lazily loaded GSAP scroll story with no smooth-scroll library". Context: #437, the stale Perch-era tokens, the research. Decision: `/`, `/faq`, `/sign-in` read v2 and Inter; `gsap@3.15.1` with ScrollTrigger by dynamic import on `/` only, after idle, never under reduced motion; CSS sticky pinning; no smooth-scroll engine. Consequences: app routes never download GSAP; about 45 KB gzip on `/` after first paint; the GreenSock licence is not OSI, acceptable for this prototype; the hero drift is the one parallax exception; the public token set goes. Alternatives: GSAP plus Lenis, framer-motion only, CSS `animation-timeline` only, a fal hero video.
- `docs/decisions/README.md` index row 0036 (Area: Design). ADR 0031 and ADR 0023 rewritten in place (public pages now on v2; two families, Inter and Geist Mono).
- `docs/DESIGN.md`: intro and Decisions "Public pages" row; Typeface (no Geist sans, the public display step); Colour (delete Public Page Colour and Landing Panel Tokens, add the hero scrim); Imagery (Landing Images table); Motion (new Public Page Motion; Libraries bullet "GSAP 3 with ScrollTrigger on `/` only, by dynamic import; no smooth-scroll library"; "no parallax, except the landing hero image drift"); Public Pages full rewrite; Acceptance and Do And Do Not updated.
- `.claude/rules/frontend.md`, `docs/architecture/frontend.md`, `.claude/agents/frontend-reviewer.md`: tokens, fonts, footer.
- `docs/GETTING-STARTED.md`, `docs/USER-GUIDE.md`, `docs/operations/demo-data.md`: "pick Robert Khoo on Choose A Desk and select Continue As Robert Khoo"; every persona's home is `/chase`.

## Work Split And Dispatch

| Chunk | Model | Depends on | Owns |
| --- | --- | --- | --- |
| **W0 Foundation** | AgentRun gpt-6.2-sol high | None | `package.json`, `bun.lock`, `index.html`, `globals.css` fonts and `--ease-cinematic`, `components/landing/tower/*`, `typefaces.test.ts`, `gsapScope.test.ts`, the tower test |
| **WA Assets** | AgentRun with fal | None, parallel | `public/landing/hero-*.webp`, contact sheet on #437 |
| **W1 Hero and motion** | AgentRun gpt-6.3-astra xhigh | W0; the story timeline needs W2 | `LandingHero.tsx`, `components/landing/motion/*`, `landing.css` |
| **W2 Main composition** | AgentRun gpt-6.3-astra xhigh | W0 | `LandingPage.tsx`, `Story.tsx`, `StoryCaseCard.tsx`, `StageTrack.tsx`, `Desks.tsx`, `Closing.tsx`, the landing deletions, the `--land-*` removal, `LandingPage.test.tsx` |
| **W3 Sign-in** | AgentRun gpt-6.3-astra xhigh | W0 | `SignInPage.tsx`, `components/sign-in/ProfileChooser.tsx`, `SignInPage.test.tsx` |
| **W4 Shell, footer, FAQ, docs** | AgentRun gpt-6.2-sol high | Code: W0. Docs: after W1 to W3 | `SiteShell.tsx`, `SiteShell.css`, `AppFooter.tsx`, `FaqPage.tsx`, the `SiteShell.test.tsx` title, `v2Classes.test.ts`, every doc above |

- **Fallback order:** meta/muse-ember-1.1 xhigh, then codex/gpt-6.2-sol. No OpenRouter. The gpt-6.3-astra worker clones the tools and sandbox of `wa603dad543-w-gpt-6-2-astra`; `max_cost_usd` raised only as needed; each run's cost is reported on #437.
- **Merge order:** W0, W2, W1 (on W2), W3, W4 code, WA (swap image paths), W4 docs, then the orchestrator's verification pass.
- The orchestrator reviews every worker patch, runs the browser checks itself, and owns the PR bodies.

## Acceptance

### Tests

**`LandingPage.test.tsx`** (28 now, at least 30 after), under `MemoryRouter` with `vi.mock('@/components/landing/motion/landingMotion')`:

1. States the claim (2).
2. Every call to action goes to sign-in: exactly two `Open Mortar` links, both `/sign-in` (3).
3. `See How It Works` links to `#story`, which exists (2).
4. Three acts in order (4).
5. Follows one unit to signed: `A-12-03`, the case title, `Mortar AI Suggests`, `Confirmed By Mei Ling`, the four stops in order (5).
6. Labels every figure as illustrative for assistive tech (3).
7. Hero signed figure equals `towerCounts().signed` (1).
8. Meets the four desks, name and role (8).
9. Body text does not match `/simulat|synthetic/i` (1).
10. No theme switcher (2).
11. Final states and no motion without `matchMedia` (2).
12. Motion loads only when allowed: reduce stub, not called; no-preference stub plus timers, called once (2).

Plus [Sign-In Tests](#sign-in-tests-13-expects-now-at-least-19-after), `typefaces.test.ts` +2, `gsapScope.test.ts`, the tower test. `SiteShell.test.tsx` and `FaqPage.test.tsx` keep their counts. `bun run floor-guard` exits 0 with no trailer.

### Browser

Build and preview `main` and the branch at 1440x900, 1280x720, 1024x600 and 390x844, light and dark, with and without reduced motion.

- **Landing:** hero claim, CTA and chips fully visible in the first viewport at all four sizes, nothing under the bar; sentence 1 on one line at 390px; the story pins and scrubs from 900px, all three acts reach final, scrolling up reverses; below 900px no pin and one-shots fire; no sideways scroll; lead and chips 4.5:1 or better over the image in both themes.
- **Reduced motion:** no GSAP chunk requested; stacked story in final state; hero final on first paint; anchor jumps instant.
- **Sign-in:** no scroll at 1024x600; Tab, arrows, Tab, Enter lands on `/chase` as the chosen profile; the tower highlight follows focus; radio names and description read correctly in a screen reader.
- **FAQ:** both themes, footer static.
- **Motion review:** record the hero intro and the story scrub; check interruptibility (scroll back mid-act), no jank on CPU 4x throttle, nothing blocks a click.

### Lighthouse (median of 3, preview then live)

| Page | Perf mobile | Perf desktop | A11y | LCP mobile | Weight | CLS |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 83 or more (aim 88) | 99 or more | 100 | 3.5 s or less | 988 KiB or less (aim 800) | 0.02 or less |
| `/sign-in` | 83 or more | 99 or more | 100 | not worse | 517 KiB or less | 0.02 or less |

### Bundle

After `bun run build`: exactly one `dist/assets/*.js` contains `ScrollTrigger`, and it is not the entry chunk; the entry chunk has no `gsap`; `dist/index.html` has no `modulepreload` for it. Signed in, `/chase`, `/bookings` and `/sales-chart` never request it.

### Gates

`bun run verify`, `bun run audit`, `bun install --frozen-lockfile` on Bun 1.4.2, the tour walk (`node scripts/demo/tour-walk.mjs`, since the tour starts from the app), smoke `--check`. Review: a fresh Opus code review, `/impeccable audit` and `break-ui` on `/` and `/sign-in`, `review-animations` on the motion.

## Risks And Cut List

### Risks

1. **LCP from the hero image.** h1 painted at t0; image `fetchpriority="high"`, `srcset`, `width` and `height`, strict budgets. Fallback: the 13 KB `sales-chart.webp` crop.
2. **Scrubbed colour on 84 cells janks on weak desktops.** Desktop only, a custom property per cell, `will-change: transform` only on the stage in view. If frames run long, switch cells to per-floor one-shots fired from timeline labels.
3. **ScrollTrigger measures too early.** Refresh after fonts and the image load; sticky, not pin.
4. **Shared-file conflicts.** The ownership table; W4 alone edits `v2Classes.test.ts` and the docs.
5. **Test floor.** Count `expect(` per file before pushing.
6. **Generic fal output.** Reference-image prompting, the negative prompt, orchestrator pick, the fallback crop.
7. **DESIGN.md conflicts** (no other animation dependency, no parallax, no video, one landing link). ADR 0036 and the rewrite in the same change set.
8. **Radix radios in jsdom.** Assert clicks in unit tests; verify arrow keys in the browser.
9. **GSAP licence at review.** The ADR states the terms; no paid plugin.

### Cut In This Order

1. The hero image preload in `index.html`.
2. The close-band photo (plain `card/ink`).
3. Mobile one-shot timelines (mobile gets final states).
4. The fal assets (use the `sales-chart` crop).
5. The sign-in tower highlight and entry stagger.
6. The desks stagger and the close sweep replay.

**Never cut:** reduced-motion final states, the lazy GSAP load and its scope test, the unchanged sign-in logic, the test floors, the illustrative labels, the ADR and the DESIGN.md rewrite.

**Follow-up issue, not here:** lazy-load the app-shell routes in `App.tsx`.

## Rebuild 2: Motion-Led Landing (#446) And 3D Sign-In (#447)

The owner was not happy with the first landing (13 Dec). This section extends the spec above and wins where they differ. Reference studied: the Kora template's live preview, for principles only (pacing, easing, scroll rooms, text and mask reveals, type ratios). Nothing is taken from it: no code, copy, images, fonts, colours as a set, section order or branding. Notes: `kora-principles.md` (local, not committed).

### What changes and why

| First build | Rebuild 2 | Why |
| --- | --- | --- |
| Hero paints still; a CSS sweep | A cinematic intro: the tower photo opens from a small rounded card to the framed hero (clip-path, about 1.8 s total), the claim arrives word by word from a soft blur | The owner wants it to feel alive from the first second |
| One pinned stage, 400vh, scrub 0.8 | Two scroll rooms at the top carry the drama (about half the scroll length); everything after reveals once and reads at normal speed | Heavy, smooth top; calm, readable bottom |
| Native scroll only | Lenis smooth scroll, `duration 0.8`, expo-out easing, synced to ScrollTrigger; touch stays native; off under reduced motion | The heavy, smooth feel is most of the effect |
| Fades and one sweep | GSAP SplitText word and line reveals (blur 5px, scale 0.92, y 8px), clip-path mask reveals on images, a 3D split exit for one headline, stacked sticky panels that bury each other, parallax on photos (under 20 percent drift) | "Much more GSAP" |
| Light ends | The page closes like a poster: the Mortar wordmark set huge (about 24vw, weight 700, tracking -0.05em, ink) across the footer | A strong last frame |

### Sections and pacing (desktop; mobile drops pins and stacking, keeps one-shot reveals)

| # | Room | Height | Copy (low verbosity, Title Case headings) | What moves |
| --- | --- | --- | --- | --- |
| 1 | Hero room (sticky) | about 300vh | h1 `Booked Is Not Sold.` / `Signed Is.`; lead `Mortar names the blocker on every stuck booking.`; `Open Mortar`, `See How It Works`; two chips (Units Booked, SPA Signed) | Intro: card to framed hero (inset 20px, radius 40px), words blur in (stagger 0.03 s from 0.95 s), lead lines at 1.15 s, buttons and chips at 1.5 s. Scroll: hero photo pushes in (scale 1 to 1.35) under an ink overlay that fades to 55 percent with `backdrop-filter: blur(10px)`; the claim leaves; a statement rises over the overlay: `Most bookings stall between the bank and the SPA.` (words blur in); then the statement splits into two halves that fly apart in 3D (rotateY 60deg, perspective 1200) as room 2 arrives |
| 2 | Story room (sticky stack) | about 400vh | h2 `From Booked To Signed`; the three acts as before (`See Every Unit`, `Name The Blocker`, `Sign The SPA`) | Three full-height rounded panels stack with CSS sticky; each covered panel scales to 0.86 and dims; act 1 panel: the 2D tower lights floor by floor (scrubbed); act 2: the case card rises and the suggestion reveals word by word, the leader line draws; act 3: the track fills and A-12-03 signs. Each panel carries a new fal photo on one side with a clip-path mask reveal |
| 3 | Desks | about 100vh | h2 `One Record, Four Desks`; four people, one line each | Cards appear once from scale 0.9, y 16, stagger 0.1, `back.out(1.3)`; avatar photos parallax 8 percent |
| 4 | Proof strip (ink surface) | about 80vh | Three figures from the tower data only, each a number and a short label (`84` Units Booked, signed count `SPA Signed`, stalled count `Named Blockers`); sr-only `Illustrative figures for an example tower.` | Digits roll per place once at 60 percent in view (reduced motion: static) |
| 5 | Close | about 100vh | h2 `Booked Is Not Sold.` / `Signed Is.`; `Open Mortar` | Close photo mask-reveals from a small card (mirror of the intro); words blur in |
| 6 | Footer poster | auto | The existing footer links, then the huge `Mortar` wordmark | Wordmark rises from y 40 percent and scales 0.94 to 1 once |

Surface rhythm: photo, canvas, shell panels, lavender tint (desks), ink (proof), photo (close), canvas footer. Never two ink blocks together. Tokens only: `bg-v2-canvas`, `bg-v2-shell`, `bg-v2-tint-lavender`, `bg-v2-card-ink`, text tokens. Coral stays limited to the A-12-03 focus ring.

### Motion engine

- Dependencies: `gsap@3.15.1` (already pinned; `SplitText` ships inside it, free) and `lenis@1.3.30`, exact pin, MIT, published 1 Dec (past the three-day cooldown). Install with `cd frontend && bun add lenis@1.3.30 --exact`. Both load only in the lazy landing motion chunk.
- Gate unchanged: no `matchMedia` (jsdom) or `prefers-reduced-motion: reduce` means no import, no Lenis, final states. `gsap.matchMedia()` with `isDesktop: (min-width: 900px)` builds rooms 1 and 2 as scrubbed pins; below 900px only one-shot reveals run.
- Lenis: `new Lenis({ duration: 0.8, easing: t => Math.min(1, 1.001 - 2 ** (-10 * t)), autoRaf: false, anchors: true })`; `lenis.on('scroll', ScrollTrigger.update)`; drive it from `gsap.ticker` with `lagSmoothing(0)`; destroy it in cleanup. Anchor links keep working (`anchors: true`); keyboard paging and find-in-page keep native behaviour.
- Scrub: `scrub: 0.4` everywhere (a light spring feel, not lag).
- Eases: intro `expo.inOut` for the card-to-hero grow, `back.out(1.3)` for word and item reveals, `none` for scrubbed timelines. Durations 0.6 to 0.9 s for reveals; intro total about 2 s.
- Properties: transform, opacity, `clip-path`, and `filter: blur()` only on text that is entering (removed after it lands). `will-change` only on the active pinned layer.
- The h1 is the LCP element: it is in the DOM and visible to the browser at first paint (the intro animates from a state applied by JS after hydration, never by CSS that hides it before JS runs).
- Reduced motion and no JS: every section is readable in its final state, stacked, with the images visible.

### Images (all regenerated, fal, synthetic only)

Generated by an AgentRun fal worker, picked by the orchestrator, then exported as AVIF plus WebP with `srcset` and explicit `width`/`height` (no layout shift). Below the fold: `loading="lazy"`, `decoding="async"`. Only the hero gets `fetchpriority="high"`.

| Asset | Master | Exports (AVIF and WebP) | Budget (AVIF) |
| --- | --- | --- | --- |
| Hero, light and dark: one slender residential tower at dusk, plain field, warm coral glow, scattered lit windows, left two thirds empty | 3840x1920 | 2560, 1920, 1280 wide; tall 1080x1620 and 828x1240 | 2560: 140 KB; 1280: 50 KB; tall: 60 KB |
| Act 1: the tower facade close up, a grid of balconies, a few windows lit | 2400x2400 | 1200, 800 square | 70 KB |
| Act 2: a quiet desk with a closed folder, a pen and a phone face down, soft window light, no text or screens | 2400x2400 | 1200, 800 | 70 KB |
| Act 3: a hand-free still of a new door key on a plain table in morning light | 2400x2400 | 1200, 800 | 70 KB |
| Close: the tower at night, most windows lit warm | 3840x1920 | 2560, 1600 | 120 KB |

Prompts follow the first build's rules: plain colour fields, shallow focus, matte, calm; negatives: text, letters, signage, logos, watermark, people's faces, skyline, purple or blue glow, 3D render look. Raw masters stay outside git (`.local-446/`).

### 3D sign-in (#447)

The right pane shows the same tower as an R3F scene: 84 instanced glass units on floor slabs, signed units glowing warm, the chosen profile's units brightening (the existing `lightsCell`), a damped tilt and a key light that follow the cursor, contact shadows, `dpr` capped at 1.75 with `PerformanceMonitor`, paused while the tab is hidden. The 2D tower is the poster and the fallback for reduced motion, no WebGL2, low-power devices and narrow screens. The chunk loads lazily after idle; a scope test keeps `three` out of the sign-in page's own module.

### Acceptance for rebuild 2

- `bun run verify` green; floor guard clean; every rewritten test file keeps at least its old `expect(` count.
- Lighthouse (local production build, compressed, median of 3): landing performance at least 83 mobile and 99 desktop, accessibility 100; sign-in the same. CLS at most 0.02.
- Reduced motion: no GSAP, Lenis or 3D chunk requested; final states on first paint; anchors jump.
- No sideways scroll at 390, 1024, 1280, 1440 and 1920, light and dark.
- Evidence on the PR: before and after at 1440 and 390, a frame strip of the scroll, Lighthouse table, reduced-motion check, the five-profile sign-in walk, and the tour starting from sign-in.
- Cut order if 06:00 MYT is at risk: proof strip digit roll, the 3D split exit, act images, then fall back to the first build's story with the new intro and Lenis. Never ship a broken landing or sign-in: anything not green by 06:00 stays out of batch 12.
