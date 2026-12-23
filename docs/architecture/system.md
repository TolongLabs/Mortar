# System architecture

Mortar uses a lean three-tier architecture: a single-page React application in the browser, a unified Bun HTTP API server, and a managed PostgreSQL database hosted on Neon.

Contents:

1.  [Architecture and components](#architecture-and-components)
1.  [Repository layout](#repository-layout)

## Architecture and components

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/system-overview-dark.svg" />
    <img src="../assets/diagrams/system-overview-light.svg" alt="Mortar system overview. The React single-page app in the browser derives every view with @mortar/core from one snapshot. It reaches the Bun server on Render in Singapore over HTTPS, where a signed HttpOnly session cookie names the profile. The Bun.serve API passes every read through scopeSnapshot, which takes access from confirmed case data, and reads PostgreSQL. The API also sends typed questions to @mortar/jev, which calls TypeSafe Jev with a server key, and passes staff questions to Ask Mortar AI, whose five read-only tools call Google Gemini with simulated data only." width="100%" />
  </picture>
</p>

The system topology separates high-frequency client interactions from asynchronous classification and document workflows:

- **Single HTTP server:** One Bun process (`server/src/index.ts`) running on a Render web service serves the compiled static assets (`frontend/dist`) via `server/src/static.ts` with client-side SPA routing fallbacks to `index.html`, while handling all `/api/*` endpoints via `createApp` (`server/src/app.ts`). This runtime replaces traditional reverse proxies such as Nginx.
- **Relational storage:** Neon PostgreSQL holds relational state (`server/db/schema.sql`), applied idempotently on server boot without seeding (`applySchema` in `server/db/reset.ts`). The server connects through Bun's native `SQL` client (`server/src/index.ts`) and maintains an in-memory snapshot cache (`server/db/snapshot-cache.ts`, `SNAPSHOT_TTL_MS = 10_000`) shared across requests and invalidated on writes (`forgetOnWrite` in `server/db/index.ts`).
- **Pure core library:** `@mortar/core` contains pure TypeScript logic with zero DOM or Node.js dependencies (`packages/core/src/index.ts`). It defines the domain contract types (`types.ts`), seeded `mulberry32` PRNG simulation (`sim/random.ts`), event log derivation rules (`sim/cases.ts`), financial risk formulas (`sim/risk.ts`), forecasting math (`sim/forecast.ts`, `sim/cohort.ts`, `sim/insights.ts`), unit layout normalization (`units.ts`), buyer/profile access scoping (`profiles.ts`), document reading rules (`documents/`), scripted assistant fallback (`brain/`), CAD DXF parsing (`packages/core/src/cad/index.ts`), and fixture datasets. Both browser and server import it.
- **Server-side intelligence:** Mortar AI, Mortar's AI layer, has two engines, both called only from the server. `@mortar/jev` (`Jev`) wraps the TypeSafe SDK or a local Anthropic-Messages-compatible model proxy (`packages/jev/src/proxyClient.ts`) to run probabilistic classifications (`server/src/index.ts`). Neither the TypeSafe API key nor any proxy secret is sent to the browser.
- **Grounded operational assistant:** Ask Mortar AI (`POST /api/assistant` and `POST /api/assistant/stream`) is where staff question Mortar AI's second engine, Google Gemini (`DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'`), implemented in `server/src/assistant/`. It grounds answers over the live memory snapshot using five read-only tools, with fenced untrusted message bodies, returning structured answers and booking citations with zero write access.
- **Document extraction pipeline:** `server/src/documents/` handles uploaded PDF, JPEG, PNG, and DOCX files (`POST /api/documents`). It sniffs magic bytes (`routes.ts`), extracts text via `unpdf`, `tesseract.js`, or `mammoth` (`extract.ts`), applies `@mortar/core` deterministic document rules (`decide`) with an optional Gemini backup (`ai.ts` over masked buyer fields in `mask.ts`), and purges unlinked document bytes after 72 hours (`server/db/documents.ts` and hourly timer in `server/src/index.ts`).
- **Persona navigation and route guarding:** `packages/core/src/profiles.ts` defines the five named demo profiles (`DEMO_PROFILES`) across four personas, and `frontend/src/lib/persona.tsx` maps their permitted pages (`PERSONA_PAGES`) and home routes (`/team` is Manager-only and `/manager` redirects to it). `frontend/src/components/layout/PersonaRoute.tsx` guards routes client-side, redirecting unauthorized routes to persona homes, while `server/src/app.ts` enforces access boundaries server-side from the signed `mortar_session` cookie.
- **Unified next step derivation:** `frontend/src/components/case/nextStep.ts` establishes single rule-based moves from `ballInCourt` (`packages/core/src/ball.ts`) as the default across cards and case panels, surfacing Jev alternatives when they differ. While What Works keeps the comparison, it relabels `call_buyer` as Compare Nearby Projects on the bookings `offersComparison` covers ([ADR 0020](/docs/decisions/0020-rule-based-default-next-step.md)).
- **Client snapshot provider:** The React client loads the scoped operational dataset via `GET /api/snapshot`, fetched lazily on the first `useSnapshot()` call so public pages never hit the API (`frontend/src/lib/data.tsx`). The browser's `SnapshotProvider` retains this data, derives all views client-side using `@mortar/core`, sends mutations over REST, and refreshes the snapshot upon completion.
- **Today is the real Malaysia day:** `server/src/index.ts` makes one clock and gives it to `createDatabase` and `createApp({ now })`; `todayInMalaysia(clock)` (`packages/core/src/sim.ts`) turns it into the calendar day at +08:00. Live booking and case event timestamps use `simNow(today, clock)`, `snapshot.meta.referenceDate` is that day, and an update dated after it is refused. The forecast model and the cached snapshot are rebuilt when the Malaysia day changes. `REFERENCE_DATE` (`2026-09-18`) is only the day the fixtures are written for: Add Demo Data generates the demo on that day, moves every date up by the same number of days to today (`demoDatasetAt`, `shiftStoryDates`), and re-matches Jev's saved answers to the moved data. `snapshot.meta.demoDatedTo` holds the day the demo was seeded for and is absent once demo data is deleted. Document upload, 24-hour Undo, and 72-hour unlinked purge clocks use the same server clock (`options.now` in `server/src/app.ts`).
- **Caching strategy:** Jev `playbooks` and `signals` reads are cache-first; `messages` extraction and `next-action` classifications are live-first (`packages/jev/src/service.ts`). Client page transitions never block on external model invocations.

## Repository layout

Mortar is structured as a Bun multi-package monorepo configured in `package.json`. It isolates core domain logic from transport and presentation layers.

| Directory        | Package / Workspace  | Responsibility                                                                                                                                                               |
| ---------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/` | `@mortar/core`       | Contract types, Monte Carlo simulation, forecasting, access scoping, document rules, CAD DXF parsing, and fixtures                                                           |
| `packages/jev/`  | `@mortar/jev`        | Server-only TypeSafe Jev service client, local proxy adapter, questions, and fallbacks                                                                                       |
| `server/`        | Workspace `server`   | Bun HTTP server, SQL schema, REST endpoints, Ask Mortar AI, document pipeline, and DB layer                                                                                  |
| `frontend/`      | Workspace `frontend` | React 19, Vite, Tailwind CSS 4, shadcn/ui components, Recharts, and Three.js with `@react-three/fiber` for the Sales Chart's 3D Building view and interiors                  |
| `agent/`         | Standalone package   | The WhatsApp agent, with its own dependencies, checks and host. It reads Mortar over `/api/mcp` and files papers through `/api/intake/whatsapp` ([README](/agent/README.md)) |
| `scripts/`       | Non-package          | Verification scripts (`house-style.ts`, `floor-guard.ts`, `audit.ts`, `pr-header.ts`), demo recording tools (`scripts/demo/`), and fixture generators                        |
| `docs/`          | Non-package          | Technical, product, architecture, research, and agent documentation                                                                                                          |

Key files within each workspace include:

- `packages/core/src/types.ts`: The binding TypeScript domain contract.
- `packages/core/src/sim.ts`: Re-exports the deterministic dataset generator, case derivations (`sim/cases.ts`), financing risk (`sim/risk.ts`), and forecasting algorithms (`sim/forecast.ts`, `sim/cohort.ts`, `sim/insights.ts`).
- `packages/core/src/jev.ts`: Shared MiniSearch playbook search, extraction proposal mapping helpers, and `playbookValidated` (approved with a named reviewer), which gates whether a playbook's action and limits are shown as guidance in What To Do and Ask Mortar AI's `search_playbooks`.
- `packages/core/src/fixtures/`: Canonical story bookings (`stories.ts`) and knowledge articles (`playbooks.ts`), seeded as drafts.
- `packages/core/src/cad/`: DXF floor-plan and site-plan parsers, unit layout mapping, and renovation package helpers (`@mortar/core/cad`).
- `server/src/index.ts`: Application bootstrap, schema application, Jev/Gemini wiring, hourly document purge timer, and static file serving (`PORT`, `idleTimeout`, `maxRequestBodySize`).
- `server/src/app.ts`: Route table, session cookie signing/verification, request validation, and SQLSTATE error mapping.
- `server/src/oauth/`: OAuth 2.1 discovery, registration, authorization, token and consent routes for MCP sign-in, stored through `server/db/oauth.ts`.
- `server/src/assistant/`: Ask Mortar AI Gemini service, read-only tools (`tools.ts`), guardrails (`guardrails.ts`), and untrusted message prompt fencing (`prompt.ts`).
- `server/src/documents/`: Document upload routes (`routes.ts`), text extraction (`extract.ts`), PII masking (`mask.ts`), AI backup (`ai.ts`), and auto-update decision pipeline (`pipeline.ts`).
- `server/db/schema.sql`: PostgreSQL table definitions applied idempotently on server start.
- `server/db/index.ts`: Database query layer, advisory locks, and snapshot cache invalidation.
- `server/db/__tests__/integration.test.ts`: Database integration suite running against isolated `TEST_DATABASE_URL`.
- `server/fixtures/jev-cache.json`: Precomputed Jev responses for offline and resilient demo operation.
- `frontend/src/lib/data.tsx`: React context providing `SnapshotProvider`, `useSnapshot()`, and `useCases()`.
- `frontend/src/lib/persona.tsx`: The four personas, home routes, and `PERSONA_PAGES` route permissions map.
- `frontend/src/components/layout/PersonaRoute.tsx`: Route guard enforcing persona page boundaries with redirection.
- `frontend/src/components/case/nextStep.ts`: Unified rule-based next step derivation and Jev alternative display.
- `frontend/src/components/bookings/CaseQuickView.tsx`: Shared quick view case panel opened from Today, Bookings, and Sales Chart.
