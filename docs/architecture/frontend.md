# Frontend architecture

The React 19 single-page application lives in `frontend/src/` and is built with Vite, Tailwind CSS 4, React Router, shadcn/ui, Recharts, and Three.js (`@react-three/fiber`).

Contents:

1.  [Providers](#providers)
1.  [Routes and guards](#routes-and-guards)
1.  [The snapshot provider](#the-snapshot-provider)
1.  [Personas and sessions](#personas-and-sessions)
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

`main.tsx` also installs global `error` and `unhandledrejection` listeners to suppress benign `ResizeObserver loop` warnings and `null` rejections from Recharts and Radix dropdown pointer tracking.

## Routes and guards

`frontend/src/App.tsx` defines three route groups:

| Route group         | Layout wrapper              | Routes                                                                                                                                               |
| ------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public site         | `SiteShell`                 | `/` (`LandingPage`), `/faq` (`FaqPage`)                                                                                                              |
| Standalone          | None                        | `/app` (`HomeRedirect` to `usePersona().home`), `/sign-in` (`SignInPage`), `*` (`NotFoundPage`)                                                      |
| App shell (open)    | `AppShell`                  | `/bookings/:id` (`BookingDetailPage`, open to every persona)                                                                                         |
| App shell (guarded) | `AppShell` + `PersonaRoute` | `/chase`, `/team` (`/manager` redirects to `/team`), `/sales-chart`, `/bookings`, `/documents/upload`, `/legal`, `/forecast`, `/import`, `/settings` |

`SiteShell` (`frontend/src/components/layout/SiteShell.tsx`) renders the fixed glass top bar (via `IntersectionObserver` on `#site-sentinel`) and the fold-over `AppFooter` (measured with `ResizeObserver` into `--footer-h`, with a `focusin` scroll listener for keyboard focus).

`AppShell` (`frontend/src/components/layout/AppShell.tsx`) renders `AppLayout` (`frontend/src/components/layout/AppLayout.tsx`), which mounts `AppSidebar`, `AppNav` (breadcrumbs, `AskTrigger`, `NotificationPopover`, `ThemeToggle`, `ProfileMenu`), `TourProvider`, `TourButton`, and the `.app-canvas` main region (`useCanvasGlow`). `AppLayout` polls `refresh()` every 30 seconds while `document.visibilityState === 'visible'` and pushes manager-flagged open tasks for the active user into `notificationStore`.

`PersonaRoute` (`frontend/src/components/layout/PersonaRoute.tsx`) checks `canPersonaOpen(persona, pathname)` against `PERSONA_PAGES`. Unauthorized visits redirect to `usePersona().home` with a warning toast.

## The snapshot provider

`SnapshotProvider` (`frontend/src/lib/data.tsx`) holds `{ snapshot, loading, error, refresh, ensure }`. `useSnapshot()` calls `ensure()` inside `useEffect`, triggering `GET /api/snapshot` (`fetchSnapshot` in `frontend/src/lib/api.ts`) lazily on the first workspace mount so public pages (`/`, `/faq`, `/sign-in`) never hit `/api/snapshot`.

`useCases()` memoizes `summarizeCases` from `@mortar/core` over the snapshot's bookings, applications, events, tasks, and `snapshot.meta.referenceDate`. After mutations, pages and panels call `refresh()` to re-fetch the scoped snapshot from the server.

## Personas and sessions

`frontend/src/lib/persona.tsx` defines the four personas in `PERSONAS` and their single source of truth for navigation and route access in `PERSONA_PAGES`:

| Persona       | Label       | Home route  | `OWNER_ROLE` mapping (`PERSONA_DESK_ROLE`) |
| ------------- | ----------- | ----------- | ------------------------------------------ |
| `sales-admin` | Sales Admin | `/chase`    | `sales_admin`                              |
| `loan-admin`  | Loan Admin  | `/bookings` | `loan_admin`                               |
| `legal-admin` | Legal Admin | `/legal`    | `legal`                                    |
| `manager`     | Manager     | `/chase`    | `sales_admin`                              |

`pagesForPersona` filters `PERSONA_PAGES` for `AppSidebar` (`frontend/src/components/layout/AppSidebar.tsx`) and hoists the active persona's `home` route to the top of the `Primary` group.

`frontend/src/lib/session.ts` persists the selected profile ID from `DEMO_PROFILES` (`packages/core/src/profiles.ts`) in `localStorage` under `mortar.profile` (wrapped in `try/catch` for private-mode browsers) and migrates legacy `mortar.persona` values (mapping `'finance'` to `'legal-admin'`). `ensureSession()` serializes `POST /api/session` calls so concurrent profile switches never apply a stale cookie, and `signOut()` calls `DELETE /api/session`. `notificationStore` (`frontend/src/lib/notificationStore.ts`) stores notifications in separate `localStorage` namespaces per profile ID.

## Theme tokens

`frontend/index.html` runs an inline script before first paint to read `localStorage.getItem('theme')` and add `.dark` to `<html>` when set to `'dark'`, or `'system'` with a dark OS preference (first-time visitors default to `'light'`). `ThemeProvider` (`frontend/src/hooks/useTheme.tsx`) prevents transition cascades during theme switches by setting `--theme-transition: none` on `<html>` across a double `requestAnimationFrame`.

`frontend/src/globals.css` declares Tailwind CSS 4 `@theme` and `@theme inline` tokens mapped to `:root` and `.dark` CSS custom properties:

- **Primitives and typography:** Neutral ink scale (`--color-ink-50`..`950`), paper scale (`--color-paper-0`..`500`), radii (`--radius-sm: 4px`, `--radius-md`/`lg`/`xl: 6px`, plus `--radius-2xl: 11.2px` and `--radius-3xl: 22.4px` for public landing cards), and `'Geist'` / `'Geist Mono'` fonts loaded in `frontend/index.html`.
- **Semantic surfaces:** `--background`, `--foreground`, `--card`, `--popover`, `--sidebar`, `--footer`, `--muted`, `--accent`, `--selected`, `--skeleton`, `--border`, `--card-border`, `--input`, and `--ring`.
- **Status and desk tones:** Six status tone groups (`--status-positive`, `--status-warning`, `--status-danger`, `--status-info`, `--status-neutral`, `--status-signed`, each with `-fg` and `-bg`), plus four muted desk identity colour pairs (`--desk-sales-*`, `--desk-loan-*`, `--desk-legal-*`, `--desk-manager-*`) used only for role badges and avatars.
- **3D model and landing tokens:** `--model-*` tokens (`structure`, `glass`, `podium`, `sky`, `sky-ground`, `plinth`, `ground`, `road`, `lawn`, `water`, `foliage`, etc.) style the 3D scale model in both light and dark modes; `--land-hue-*` tokens style the public landing panel.
- **Canvas dot grid and reduced motion:** `.app-canvas` draws a 20 px radial dot grid (`--canvas-dot`) with a pointer-tracking bloom (`useCanvasGlow.ts` writing `--canvas-spot-x` and `--canvas-spot-y` on fine-pointer devices when motion is allowed). Under `prefers-reduced-motion: reduce`, translations and sliding transitions are disabled and colour/opacity transitions collapse to `120ms`.

## The tour

The guided walkthrough lives in `frontend/src/tour/`, mounted inside `AppLayout` (`TourProvider` and `TourButton`).

- **Launching:** `TourButton` (`TourButton.tsx`) renders a floating help button (`data-tour-button`, hidden while `#root[inert]` is set by an expanded modal) that opens a dialog to pick a persona and start the tour.
- **Navigation and keyboard:** `TourProvider` (`TourProvider.tsx`) drives persona-specific step lists from `TOUR_STEPS` (`tourSteps.ts`), resolves `/bookings/:id` dynamically to a stalled or open booking, restarts at step 0 if the persona changes, and ends the tour if the user navigates away manually. It binds `Escape`, `ArrowLeft`, and `ArrowRight`, skipping keystrokes inside `input`, `textarea`, `select`, `[contenteditable="true"]`, `[role="combobox"]`, `[role="dialog"]`, and `[role="radiogroup"]`.
- **Spotlight:** `Spotlight` (`Spotlight.tsx`) queries `step.target` (`[data-tour="..."]`), opens an inactive Radix tab (`[role="tabpanel"][data-state="inactive"]`) if needed, tracks layout changes via `MutationObserver` and `ResizeObserver`, and renders the highlight border and caption popover (falling back to bottom-center if the target is hidden).

## The 3D building view

`SalesChartPage` (`frontend/src/pages/SalesChartPage.tsx`) offers both a 2D `SalesChartGrid` and a lazily loaded 3D `SalesChartBuilding` (`frontend/src/components/sales-chart/SalesChartBuilding.tsx`).

- **Fallback and defaults:** `canUseWebGL()` (`webgl.ts`) probes for a `webgl2` context and releases it immediately. On first visit, `SalesChartPage` defaults to `'building'` when WebGL 2 is available and `window.innerWidth >= 720`, persisting the user's toggle in `mortar.salesChart.view`. `BuildingBoundary` (`BuildingBoundary.tsx`) catches scene or GPU failures and falls back to the 2D grid.
- **Pure geometry and token colours:** `towerModel.ts` builds double-loaded tower slabs, balconies, podiums, cores, crowns, and world bounds in metres (`BAY_WIDTH`, `BAY_DEPTH`, `FLOOR_HEIGHT`, `PODIUM_HEIGHT`), and `siteModel.ts` generates the timber plinth, roads, arrival, facility deck, trees, and site labels, both without WebGL dependencies. `sceneColors.ts` reads `--model-*` and `--status-*` tokens from `document.documentElement`, updating on light/dark toggles via a `MutationObserver`.
- **On-demand rendering and controls:** The `@react-three/fiber` `<Canvas>` uses `frameloop="demand"`, calls `invalidate()` on geometry/colour/camera updates, and restores on `webglcontextrestored`. `@react-three/drei` `OrbitControls` restricts polar angles between 15 and 75 degrees; `WheelZoom` zooms on `Ctrl`/`Cmd` + wheel (clamped `0.7` to `8`) so normal scrolling moves the page; and `ExpandableViewport` (`ExpandableViewport.tsx`) frames inline or portals an 80% expanded modal to `document.body` at `z-[62]`/`z-[63]` while marking `#root` `inert`.
- **Walk-in interiors:** Selecting a unit queries `GET /api/layouts/unit/:unit` (`fetchUnitLayout`); when a floor plan exists, `SalesChartBuilding` lazy-loads `InteriorScene` and `InteriorChrome` (`interior/InteriorScene.tsx`) with bare or renovation package finishes (`useRenovationPackages`).
- **The walk-in move:** A hover that rests on a unit looks its floor plan up (`fetchUnitLayout`, debounced), so the click that selects it can start the move at once. `WalkDriver` (in `SalesChartBuilding.tsx`, so it runs before the interior chunk has loaded) moves the camera along the path of `interior/walkIn.ts`: a glide to the unit's facade, then a walk in across the facade to the entry viewpoint, about four seconds in all, one continuous move with no stop between the stages. The interior mounts hidden and prepares itself (`prepareRoom` in `interior/InteriorScene.tsx`): its shader programs link in parallel under the final lights (`compileAsync`), its textures upload one per frame, its environment map is built after its own programs are linked early, and its shadow pass runs once out of view. Only then is the room shown, in the same commit that collapses the unit's box in the tower; the shadow map is drawn once at that moment and reused while the camera walks in, since nothing that casts a shadow moves. Until the reveal the clock creeps instead of freezing, so a slow machine stretches the glide, and after a late reveal the walk runs up to 1.3 times faster to win the lost time back. The walk ends in the same landing as a room move: the orbit pivot moves half a metre ahead of the eye and the page is told the viewer has entered (`onEntered`), while `Rig` keeps the room-to-room moves and the fly out. With `prefers-reduced-motion: reduce` the view cuts to the entry pose once the room is ready. Swapping Bare and Renovated prepares the new room behind the old one and swaps them in one commit. `window.__mortarWalkIn` (`interior/walkTelemetry.ts`) records the start, ready, shown and settled times, the frames of the move and the last 600 canvas render times; [decision 0031](/docs/decisions/0031-walk-in-prepare-before-reveal.md) records why.
