# Frontend architecture

The React 19 single-page application lives in `frontend/src/` and is built with Vite, Tailwind CSS 4, React Router, shadcn/ui, Recharts, and Three.js (`@react-three/fiber`).

Contents:

1.  [Providers](#providers)
1.  [Routes and guards](#routes-and-guards)
1.  [The snapshot provider](#the-snapshot-provider)
1.  [Personas and sessions](#personas-and-sessions)
1.  [Overview](#overview)
1.  [The What Works store](#the-what-works-store)
1.  [Theme tokens](#theme-tokens)
1.  [The tour](#the-tour)
1.  [The 3D building view](#the-3d-building-view)

## Providers

`frontend/src/main.tsx` mounts the root React tree in the following order:

1.  `AppErrorBoundary` (`frontend/src/components/layout/AppErrorBoundary.tsx`): catches unhandled rendering errors and shows a recovery card with Reload and Back To App (`/app`). For dynamic import chunk-load errors after a deploy, it auto-reloads once, guarded by a 30-second `sessionStorage` timestamp (`app-chunk-recovery-ts`).
1.  `BrowserRouter` and `ScrollToTop`: manages client routing and resets scroll position on route changes.
1.  `ThemeProvider` (`frontend/src/hooks/useTheme.tsx`): manages `'light'`, `'dark'`, and `'system'` themes under the `theme` `localStorage` key, defaulting to `'light'`.
1.  `PersonaProvider` (`frontend/src/lib/persona.tsx`): provides the active `StaffProfile` and `persona`.
1.  `ProfileWorkspace` (in `main.tsx`): mounts `<SnapshotProvider key={profile.id}>` around `<App />` and `<Toaster position="bottom-center" />`. Keying `SnapshotProvider` by `profile.id` clears client workspace state and unmounts Ask Mortar AI streams whenever the active profile switches.
1.  `ChatProvider` (`frontend/src/components/brain/ChatProvider.tsx`, above the router): holds the Mortar AI page's chats for one profile, and clears them on a profile switch or sign-out. The server saves them: the page reads the list when it opens and a thread's turns when that thread is opened, and sends `save: true` with each question. The Ask Mortar AI panel uses the same chats: the booking's thread on a booking page, Today anywhere else. The Guided Tour passes `saved={false}`, so its chats are never read or saved. The request, answer and approve flow is `useChatSessions` (`chatSessions.ts`). An answer ends its turn as soon as it arrives. The request stays open behind it for the `suggestions` and `saved` events, and the next question waits for that before it is sent, because the server reads the turns before it from the saved thread. `useAsk` gives both views a thread's opening questions, and `ThreadScroller` opens a thread at its end on both, so its `suggestions` are in view. The store also keeps the last dashboard address of the visit, which `useDashboardPage` (`assistantPage.ts`) turns into `page: { name, bookingId?, from: 'dashboard' }` for questions asked on the Mortar AI page, only while the role may open the page and the booking is in the snapshot. Ask sends the page under it, without `from`. Deleting Today puts an empty chat in its place. When Today has asked a booking's thread (`thread_ask`), the list is read again, and so are that thread's turns if they were already here, so it shows the new turn without a reload.

`main.tsx` also installs global `error` and `unhandledrejection` listeners to suppress benign `ResizeObserver loop` warnings and `null` rejections from Recharts and Radix dropdown pointer tracking.

## Routes and guards

`frontend/src/App.tsx` defines three route groups:

| Route group         | Layout wrapper              | Routes                                                                                                                                                           |
| ------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public site         | `SiteShell`                 | `/faq` (`FaqPage`)                                                                                                                                               |
| Standalone          | None                        | `/` (`LandingPage`), `/app` (`HomeRedirect` to `usePersona().home`), `/sign-in` (`SignInPage`), `*` (`NotFoundPage`)                                             |
| App shell (open)    | `AppShell`                  | `/ai` (`MortarAiPage`, open to every persona), `/bookings/:id` (`BookingDetailPage`, open to every persona), `/bookings/:id/flow` (redirects to `/bookings/:id`) |
| App shell (guarded) | `AppShell` + `PersonaRoute` | `/chase`, `/team` (`/manager` redirects to `/team`), `/sales-chart`, `/bookings`, `/documents/upload`, `/legal`, `/forecast`, `/import`, `/settings`             |

The Today menu in `ThreadRail` opens a blank `BookingDialog` for profiles with access to `/import`, without changing threads or clearing the composer. On both chat surfaces, `useAsk` routes explicit booking requests directly to `BookingDialog`. Pasted fields and single-row booking sheets first prompt the user to review or decline. `ChatDropZone` and the file picker share a handler. CSV, XLSX, TSV and TXT files are read in the browser. The glass drop target fades in and out over the chat with a fixed 24 px blur. The review and success states share a dialog with the app’s reduced-motion behavior. The sheet and chat readers use the same header aliases. The attachment and recognized booking text stay out of assistant requests and saved chats. The unsaved fields live in the browser for that review only. `checkChatBooking` uses the project settings, held units and the sheet reader. The person can correct the details before selecting Create Booking. That calls the same `POST /api/bookings/import` route as Add Bookings, with one draft. The server still checks the session, role, sales owner and unit availability.

`SiteShell` (`frontend/src/components/layout/SiteShell.tsx`) renders the fixed 76 px bar, which gains the glass surface once a scroll listener finds the page more than 24 px down. `AppFooter` sits directly after the page column in document flow.

`/` renders `LandingPage` for everyone, signed in or not. It brings its own bar, footer and scroll line (`frontend/src/components/landing/`) and its own styles (`landing.css`, `product-views.css`), so it uses neither `SiteShell` nor the v2 tokens. It alone calls `useLandingMotion`, which marks the page before the first paint and then imports the GSAP and Lenis chunk when motion is allowed. From 900 px that chunk drives pinned scenes with CSS sticky; below 900 px it only fades blocks in. Lenis runs at every width, and touch scrolling stays native. Under reduced motion the chunk is never requested and every section stands finished. See [Public Page Motion](/docs/DESIGN.md#public-page-motion).

`AppShell` (`frontend/src/components/layout/AppShell.tsx`) renders `AppLayout` (`frontend/src/components/layout/AppLayout.tsx`): on a plain `bg-v2-canvas` window that never scrolls, two shells sit 16 px apart, `AppSidebar` and the content shell (`main[data-content-shell]`), which is the only element that scrolls. `ScrollToTop` lands each route change at the top of it. The dashboard and Mortar AI share the shell, so the sidebar stays mounted when the view changes. It holds the brand row with `NotificationPopover`, `ModeSwitch`, the slash search (`SidebarSearch`, also opened by the `/` key), the view's own part, `ProfileMenu` and `ThemeToggle`; it collapses to a 72 px rail from the logo tile and remembers that in `mortar.sidebar.collapsed`. The view's own part is `SidebarViews`: the `AddMenu` and Ask (`AskTrigger`) buttons over the page links on the dashboard, and `ThreadRail` on Mortar AI. It plays the change as one set of Web Animations on transform and opacity, which the browser runs off the main thread, and mounts both parts only while it plays. `useAiView` tells it the view at the press through `useOptimistic`, because the router draws the new page in a transition that ends later. Below `lg` (`useIsDesktop`) the same body opens as a drawer from `AppNav`, a slim top bar with `ModeSwitch`, `NotificationPopover` and, on the dashboard, breadcrumbs and `AskTrigger`. `AppLayout` also mounts `TourProvider` and `TourButton`, and polls `refresh()` every 30 seconds while `document.visibilityState === 'visible'` and pushes manager-flagged open tasks for the active user into `notificationStore`. The simple booking flow page (`/bookings/:id/flow`) uses that shell: the Hero Card, then the next-step card with Banks beside it, a full-width Progress card, then Mortar Did This beside Papers.

`MortarAiPage` (`frontend/src/pages/MortarAiPage.tsx`) draws its own content shell, which does not scroll. It and `ThreadRail` read the open chat and the threads from `useThreads`. It reads the brief (`useBrief`) and the queue (`useQueue`) once for the page, so one opening is one visit whichever chat is shown. A chat is shown as new only once `history` is `loaded` with no turns. `useToday` makes one list of rows from the brief, the unconfirmed readings (`waitingReadings`) and the queue. `TodayCards` draws the first of them under Today's question box and `SidePane` draws them all, after the bookings the chat's answers named and today's threads. From `lg` it is an `aside` beside a started chat; below that, and over the first view, it is a `Sheet`, which hands focus back to what had it. `usePanePrefs` keeps the person's choice in `mortar.ai.pane` and the folded lists for the visit. `ThreadScroller` follows on when the pane changes its width, and the browser's scroll anchoring keeps the line being read. The page passes `citedBeside` to `ChatThread`, so an answer there only says its bookings to a screen reader, and Ask keeps `CitedBookings` under it. `useFit` keeps a new chat inside its pane: before each paint, and when the pane or a part of it changes size, it names in `data-gone` the parts that give way, until the rest fits. `bookingOpening` (`packages/core/src/brain/questions.ts`) gives a new booking thread its heading, from `bookingJourney` and `journeyCurrent` as the booking page's `JourneyLine` reads them, and its questions. Those are sent in sentence case, because the server's masker reads Title Case as names; `server/src/assistant/__tests__/booking-questions.test.ts` checks it.

A row asks through `askAbout`, which opens the booking's thread and sends `about` with the question. The server answers with a block. `ReadingBlock` and `BankEmailBlock` carry ids and draw from the snapshot and the brief, so they show the present state, and `NextStepBlock` is kept as it was asked. `ReadingBlock` decides through the same `ProposalReading`, `ProposalDecision` and `useMessageReview` as the booking page's `MessagesPanel`.

`PersonaRoute` (`frontend/src/components/layout/PersonaRoute.tsx`) checks `canPersonaOpen(persona, pathname)` against `PERSONA_PAGES`. Unauthorized visits redirect to `usePersona().home` with a warning toast. Switching profile never meets that guard: `ProfileMenu` checks the page with `canPersonaOpen`, or the booking with `canAccessBooking` on the records already loaded, and changes the profile and the address in one transition, to `/chase` when the page is not the new person's.

## The snapshot provider

`SnapshotProvider` (`frontend/src/lib/data.tsx`) holds `{ snapshot, loading, error, refresh, ensure }`. `useSnapshot()` calls `ensure()` inside `useEffect`, triggering `GET /api/snapshot` (`fetchSnapshot` in `frontend/src/lib/api.ts`) lazily on the first workspace mount so public pages (`/`, `/faq`, `/sign-in`) never hit `/api/snapshot`.

`useCases()` memoizes `summarizeCases` from `@mortar/core` over the snapshot's bookings, applications, events, tasks, and `snapshot.meta.referenceDate`. After mutations, pages and panels call `refresh()` to re-fetch the scoped snapshot from the server.

## Personas and sessions

`frontend/src/lib/persona.tsx` defines the four personas in `PERSONAS` and their single source of truth for navigation and route access in `PERSONA_PAGES`:

| Persona       | Label       | Home route | `OWNER_ROLE` mapping (`PERSONA_DESK_ROLE`) |
| ------------- | ----------- | ---------- | ------------------------------------------ |
| `sales-admin` | Sales Admin | `/ai`      | `sales_admin`                              |
| `loan-admin`  | Loan Admin  | `/ai`      | `loan_admin`                               |
| `legal-admin` | Legal Admin | `/ai`      | `legal`                                    |
| `manager`     | Manager     | `/ai`      | `sales_admin`                              |

Each page lists the personas that may open it and, in `sidebar`, its slot in each persona's sidebar. A persona that may open a page without a slot reaches it from the page's `group`: `account` (More in `ProfileMenu`) or `add` (`AddMenu`). `pagesForPersona(persona, group)` returns one group, sidebar pages in slot order, and `navGroupFor` says where a persona reaches a page.

| Persona     | Sidebar                                                                                           | Profile menu, More |
| ----------- | ------------------------------------------------------------------------------------------------- | ------------------ |
| Sales Admin | Overview, Bookings, Sales Chart, Upload Document, Add Bookings, Forecast, What Works              | Settings           |
| Loan Admin  | Overview, Bookings, Sales Chart, Upload Document, Forecast, What Works                            | Settings           |
| Legal Admin | Overview, Legal, Bookings, Sales Chart, Upload Document, Forecast, What Works                     | Settings           |
| Manager     | Overview, Sales Chart, Bookings, Legal, Upload Document, Add Bookings, Team, Forecast, What Works | Settings           |

`AddMenu` (`frontend/src/components/layout/AddMenu.tsx`) offers Paste A Message and Upload Document to everyone, and New Booking (`/import?tab=type`) and Import A Sheet (`/import`) to the personas that may open `/import`. On a case that still takes updates, `onRecord` adds Record An Update. With a `bookingId` (the sidebar passes the case the route is on), Paste A Message opens `/bookings/:id?add=message`, which `BookingDetailPage` turns into its message panel; without one, `FindBooking` first asks which booking. Upload Document opens `/documents/upload`, which matches the file to its booking.

`UsualPapersCard` (`frontend/src/components/case-v2/UsualPapersCard.tsx`) draws the rows `usualPapers` returns, and `CopyMessageDialog` takes the needed ones as `papers` to draft one request for all of them. `Open WhatsApp` in that dialog is a plain link to [`GET /api/bookings/:id/whatsapp`](/docs/architecture/api.md#the-whatsapp-redirect), so the page never holds the phone number.

Choose A Desk (`frontend/src/pages/SignInPage.tsx`) presents the five named profiles as one labelled radio group, preselects the stored profile and opens Mortar AI (`/ai`) for the selected persona on submit.

`frontend/src/lib/session.ts` persists the selected profile ID from `DEMO_PROFILES` (`packages/core/src/profiles.ts`) in `localStorage` under `mortar.profile` (wrapped in `try/catch` for private-mode browsers) and migrates legacy `mortar.persona` values (mapping `'finance'` to `'legal-admin'`). `ensureSession()` serializes `POST /api/session` calls so concurrent profile switches never apply a stale cookie, and `signOut()` calls `DELETE /api/session`. `notificationStore` (`frontend/src/lib/notificationStore.ts`) stores notifications in separate `localStorage` namespaces per profile ID. `notify.success` requires an `href` (an app path, or `null` when there is nothing to open): the case for a booking, its list page for a bulk action, the page itself otherwise (a test scans every caller). The path is checked by `isAppPath`; clicking it in the bell marks it read, closes the panel and opens the path with the router. An older entry with no valid `href` shows as plain text, read once the panel opens.

## Overview

`ChasePage` (`frontend/src/pages/ChasePage.tsx`) draws `/chase`: `ManagerOverview` for the Manager, `TodayHome` for the three desks, and All Actions for both at `?view=all`.

- **Composition:** `LAYOUT` in `TodayHome` holds one named CSS grid for each desk, used from the `xl` breakpoint. The markup keeps one order, Do This Now, Next Up, then the desk's cards, for a phone and a screen reader.
- **Figures:** `overview/desk.ts` turns the snapshot into what each card draws, with the functions other pages use (`ballInCourt`, `usualPapers`, `legalQueue`, `recentBookings`), so a figure is the same on every page. `caseWords` there shortens the rule's sentence to the one line a card has room for. `overview/DeskCards.tsx` only draws.
- **One queue:** `deskQueue` (`overview/queue.ts`) gives the sidebar its count, and Overview lists the same cases. Both read the offers and bankers through `useTell` (`frontend/src/lib/useTell.ts`), which asks `GET /api/tell-context` once per snapshot and profile.
- **Loading:** `TodayHome` keeps its skeleton until `useTell` has settled, so the queue is drawn once. A failed read settles too, and the rules run without those facts. `WhatToSay` asks for Mortar AI's wording in the background and shows it only in its popover.
- **Fit:** `useFitItems` (`overview/useFitRows.ts`) measures the real rows and hides every row from the first that would be cut. Where nothing is measured, as in jsdom, every row shows.
- **Tabs:** `components/ui/tabs.tsx` holds the pill switch for All Actions, the report tables and the connection steps in Settings. `SlidingPill` is the pill, and `Your Tasks` uses it for Mine and Everyone.

## The What Works store

`frontend/src/lib/whatWorks.ts` holds the last What Works run in this browser. Under `mortar.whatWorks` it stores the sample, the run number and the step kept before that run, and works the result out again with `runWhatWorks` from `@mortar/core`, inside `try/catch` so a private window still runs. `useWhatWorks()` gives the page its result. `useKeptStep()` and `keptStep()` give every other screen the step Mortar kept, or `null`. Nothing is sent to the server ([ADR 0043](/docs/decisions/0043-what-works-fair-test.md)).

## Theme tokens

`frontend/index.html` runs an inline script before first paint to read `localStorage.getItem('theme')` and add `.dark` to `<html>` when set to `'dark'`, or `'system'` with a dark OS preference (first-time visitors default to `'light'`). `ThemeProvider` (`frontend/src/hooks/useTheme.tsx`) prevents transition cascades during theme switches by setting `--theme-transition: none` on `<html>` across a double `requestAnimationFrame`.

`frontend/src/globals.css` declares Tailwind CSS 4 `@theme` and `@theme inline` tokens mapped to `:root` and `.dark` CSS custom properties:

- **Soft Ledger:** the app shell and public pages read the `--v2-*` set through `bg-v2-*`, `text-v2-*`, `rounded-v2-*` and `shadow-v2-*`. Both use a plain `bg-v2-canvas` and semantic tokens for status and role tones.
- **Typefaces:** `frontend/index.html` loads Inter for text and Geist Mono for codes. Tailwind exposes them as `font-v2-sans` and `font-v2-mono`. The global body and heading families use Inter.
- **3D model:** `--model-*` and `--status-*` style the Sales Chart's 3D scale model and unit states in both themes.
- **Reduced motion:** the global media query disables translations and sliding transitions, caps colour and opacity transitions at 120 ms and makes scroll jumps instant. Public entry, scroll and highlight effects resolve to their final states.

## The tour

The Guided Tour lives in `frontend/src/tour/`. `TourProvider` sits in `main.tsx` above the router, and `TourButton` sits in `AppLayout`.

- **Launching:** `TourButton` renders the floating help button (`data-tour-button`) above every overlay. Its dialog starts the story, or carries on from the step a person left part way.
- **The story:** `story/script.ts` holds `TOUR_STEPS`, one list in six chapters. Each step names its person (`who`), its moment in the story (`beat`), its page (`route`), what it lights (`target`), the button a person would press (`press`) and what the tour does on the page first (`stage`).
- **The practice copy:** `story/practiceCopy.ts` builds the demo project in the browser with `demoDatasetAt` and moves Lim's booking through the beats. `practiceSnapshotFor` scopes it for each person with `scopeSnapshot`. `story/practiceServer.ts` answers the pages' calls through the `lib/practice.ts` seam in `request()`, and refuses and logs any call it does not know.
- **The stage:** while the tour runs, `TourProvider` draws `TourStage` in place of the app: `App` on its own `MemoryRouter`, inside `PracticePersona` and `PracticeSnapshot`. The real router, session and snapshot leave the page and come back unchanged when the tour ends. `practiseWhatWorks` keeps sample runs out of storage.
- **Guard and keyboard:** `useStageGuard` swallows presses and keys aimed at the page, except the lit button and the map, keeps Tab inside the story's layer, takes focus back from any page part that grabs it, and binds `ArrowLeft`, `ArrowRight` and `Escape`. `useStageActions` runs a step's own clicks on the page through `onStage`, and `StageChat` asks the question of a step in a booking's thread, with the row it is `about` when it has one.
- **Spotlight:** `Spotlight` softens the page around the target, rings the lit button and places the card beside the target, never over the lit button. A target too tall to stand beside gets the card at the top or bottom of the screen. `StoryCard` holds the opening, chapter and closing cards, and `TourStepBar` the chapter bar.

## The 3D building view

`SalesChartPage` (`frontend/src/pages/SalesChartPage.tsx`) offers both a 2D `SalesChartGrid` and a lazily loaded 3D `SalesChartBuilding` (`frontend/src/components/sales-chart/SalesChartBuilding.tsx`).

- **Fallback and defaults:** `canUseWebGL()` (`webgl.ts`) probes for a `webgl2` context and releases it immediately. On first visit, `SalesChartPage` defaults to `'building'` when WebGL 2 is available and `window.innerWidth >= 720`, persisting the user's toggle in `mortar.salesChart.view`. `BuildingBoundary` (`BuildingBoundary.tsx`) catches scene or GPU failures and falls back to the 2D grid.
- **Pure geometry and token colours:** `towerModel.ts` builds double-loaded tower slabs, balconies, podiums, cores, crowns, and world bounds in metres (`BAY_WIDTH`, `BAY_DEPTH`, `FLOOR_HEIGHT`, `PODIUM_HEIGHT`), and `siteModel.ts` generates the timber plinth, roads, arrival, facility deck, trees, and site labels, both without WebGL dependencies. `sceneColors.ts` reads `--model-*` and `--status-*` tokens from `document.documentElement`, updating on light/dark toggles via a `MutationObserver`.
- **On-demand rendering and controls:** The `@react-three/fiber` `<Canvas>` uses `frameloop="demand"`, calls `invalidate()` on geometry/colour/camera updates, and restores on `webglcontextrestored`. `@react-three/drei` `OrbitControls` restricts polar angles between 15 and 75 degrees; `WheelZoom` zooms on `Ctrl`/`Cmd` + wheel (clamped `0.7` to `8`) so normal scrolling moves the page; and `ExpandableViewport` (`ExpandableViewport.tsx`) frames inline or portals an 80% expanded modal to `document.body` at `z-[62]`/`z-[63]` while marking `#root` `inert`.
- **Walk-in interiors:** Selecting a unit queries `GET /api/layouts/unit/:unit` (`fetchUnitLayout`); when a floor plan exists, `SalesChartBuilding` lazy-loads `InteriorScene` and `InteriorChrome` (`interior/InteriorScene.tsx`) with bare or renovation package finishes (`useRenovationPackages`). While the tower view sits idle, `prewarmInterior` fetches and decodes the finishes; furniture loads when a room needs it. On a walk-in, a cover stays over the canvas until the room's assets are in and its shaders are compiled (at most 6 s); the fly-in starts as it lifts, and a stalled frame slows the flight instead of skipping it.
