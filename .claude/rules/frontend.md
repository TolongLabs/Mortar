---
paths:
  - 'frontend/**'
---

# Frontend rules

The React 19 + Vite SPA in `frontend/`. Follow `docs/DESIGN.md` for anything visual; every layout, token and copy choice here is checkable in the code.

Contents:

1.  [Primitives and tokens](#primitives-and-tokens)
1.  [Layout, z-index and plain language](#layout-z-index-and-plain-language)
1.  [Personas, routing and sessions](#personas-routing-and-sessions)
1.  [Secrets and exports](#secrets-and-exports)
1.  [Testing gotchas](#testing-gotchas)

## Primitives and tokens

- **Use shadcn/ui primitives.** Add new UI primitives with `bunx shadcn add <component>` inside `frontend/` (`frontend/components.json`), never hand-written. Use `frontend/src/components/ui/` and `DateField` (`frontend/src/components/bookings/DateField.tsx`), never browser-native `<input type="date">`, `<select>`, or unstyled buttons/dialogs.
- **Consume semantic tokens from `frontend/src/globals.css`.** `docs/DESIGN.md` drives the Tailwind 4 `@theme` ink and paper tokens for light and dark mode. App and public pages read the `--v2-*` tokens through `bg-v2-*`, `text-v2-*`, `rounded-v2-*` and `shadow-v2-*`. Use Inter for interface text and Geist Mono for codes. The landing alone has its own fixed palette and Manrope, in `frontend/src/components/landing/landing.css` (`docs/DESIGN.md`, ADRs 0031, 0035 and 0036).

## Layout, z-index and plain language

- **Pair every responsive `grid` with `grid-cols-1`.** A bare `grid sm:grid-cols-N` without a base `grid-cols-1` overflows horizontally on mobile.
- **Keep floating menus at `z-[80]`.** `DialogContent` sits at `z-[71]` (`frontend/src/components/ui/dialog.tsx`). `PopoverContent` (`popover.tsx`), `SelectContent` (`select.tsx`) and `DropdownMenuContent` (`DropdownMenu.tsx`) must sit at `z-[80]` so controls inside a dialog open above it.
- **Focus the sheet, not its first control.** `CaseQuickView` focuses the sheet itself in `onOpenAutoFocus` so opening it does not trigger the risk chip's tooltip.
- **Plain language copy.** Follow `docs/DESIGN.md#plain-language`. `frontend/src/lib/api.ts` surfaces server 4xx refusals in plain text and maps 5xx, timeout and network errors to plain messages (`TIMEOUT_MESSAGE`, `NETWORK_MESSAGE`, `SERVER_ERROR_MESSAGE`), never raw HTTP status codes or routes. Keep one next step per case (`frontend/src/components/case/nextStep.ts`), and keep Manager queue figures free of percentages and Jev scores (`TodayRail.tsx`, `STALLED_VALUE_DEFINITION`).

## Personas, routing and sessions

- **`PERSONA_PAGES` drives both sidebar and guard.** `frontend/src/lib/persona.tsx` defines `PERSONAS` and `PERSONA_PAGES`; `AppSidebar`, `AddMenu` and `ProfileMenu` read it through `pagesForPersona(persona, group)` (each page's `sidebar` slots, else its `group`: `add` or `account`), and `PersonaRoute` (`frontend/src/components/layout/PersonaRoute.tsx`) enforces the same map. Mortar AI (`/ai`) is every persona's home, in its own shell and open to all, so it is not in `PERSONA_PAGES`.
- **Keep public and shared routes in their shells (`frontend/src/App.tsx`).** `SiteShell` wraps `/faq` with a fixed bar and an `AppFooter` in normal document flow. The landing (`/`) stands alone with its own bar and footer. Only the landing imports GSAP and Lenis, dynamically when reduced motion is off, and its reveals fade with `opacity`, never `autoAlpha`. `/bookings/:id` sits inside `AppShell` open to every persona; `/app` and `/sign-in` stay outside `AppShell` and `PersonaRoute`.
- **Route API calls through `frontend/src/lib/api.ts` and `session.ts`.** `ensureSession()` serializes `POST /api/session` and sends `X-Mortar-Profile` matching the signed cookie. `ProfileWorkspace` (`frontend/src/main.tsx`) keys the snapshot provider and routed app by profile ID so switching profiles clears cached state and cancels pending Ask streams.
- **Wrap `localStorage` access in `try/catch`** (`frontend/src/lib/session.ts`, `frontend/src/lib/persona.tsx`, `frontend/src/lib/notificationStore.ts`) because private-mode browsers throw.

## Secrets and exports

- **Never put secrets in `VITE_*` variables or client code.** `frontend/vite.config.ts` loads root env only for `FRONTEND_PORT` and `PORT` proxy wiring.
- **Keep IC and phone out of the closed export.** `buildClosedExportRows` (`frontend/src/components/bookings/closedExport.ts`) omits `ic` and `phone` by type (`ClosedExportRow`), and `downloadClosedExport` lazy-loads `write-excel-file/browser` (just as `readSheetFile.ts` lazy-loads `read-excel-file/browser`).

## Testing gotchas

- **WebGL 3D view (`SalesChartBuilding`).** jsdom lacks WebGL, so tests mock `@/components/sales-chart/SalesChartBuilding` and `webgl.ts`. Because the scene renders on demand, call `invalidate()` after changing anything the scene draws from.
- **Radix Popover in jsdom.** Tests rendering `DateField` or `Popover` mock `@/components/ui/popover` with `frontend/src/components/bookings/__tests__/inlinePopover.tsx` so floating-ui measuring does not stall jsdom. Tests opening `TaskCloseOut` (`[role="radiogroup"]`) stub `ResizeObserver`.
