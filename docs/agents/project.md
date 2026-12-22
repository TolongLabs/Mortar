# Project

Mortar is an internal operations tool for a Malaysian property developer. Sales, loan administration, and legal staff track every unit booking until the Sale & Purchase Agreement (SPA) is signed.

Contents:

1.  [Personas and routes](#personas-and-routes)
1.  [Stack and workspaces](#stack-and-workspaces)
1.  [Commands](#commands)

## Personas and routes

The app is used as one of four personas, switched in the header. Five named demo profiles sit behind the four personas (`DEMO_PROFILES` in `packages/core/src/profiles.ts`). The active profile ID is persisted in `localStorage` under `mortar.profile`, and `mortar.persona` is still written alongside it (`frontend/src/lib/persona.tsx`, `frontend/src/lib/session.ts`).

| Persona     | Home route |
| ----------- | ---------- |
| Sales Admin | `/ai`      |
| Loan Admin  | `/ai`      |
| Legal Admin | `/ai`      |
| Manager     | `/ai`      |

Routes (`frontend/src/App.tsx`):

| Route               | Access               | Purpose                                                          |
| ------------------- | -------------------- | ---------------------------------------------------------------- |
| `/`                 | Public               | Landing page, the same signed in or signed out                   |
| `/faq`              | Public (`SiteShell`) | FAQ                                                              |
| `/sign-in`          | Public               | Named demo profiles and a signed server session, no password     |
| `/app`              | Signed-in            | Redirects to the active persona's home                           |
| `/ai`               | Every persona        | Mortar AI chat page, every persona's home                        |
| `/bookings/:id`     | Every persona        | Case detail                                                      |
| `/chase`            | Every persona        | Today queue                                                      |
| `/team`             | Manager only         | Team load view (`/manager` redirects here)                       |
| `/sales-chart`      | Every persona        | Unit grid and 3D showhouse view                                  |
| `/bookings`         | Every persona        | Bookings list                                                    |
| `/documents/upload` | Every persona        | Upload Document intake                                           |
| `/legal`            | Legal Admin, Manager | SPA execution queue                                              |
| `/forecast`         | Every persona        | Projected signings and reports                                   |
| `/what-works`       | Every persona        | Test a next step on simulated bookings, keep or drop it          |
| `/import`           | Sales Admin, Manager | Add Bookings                                                     |
| `/settings`         | Every persona        | Settings, project layout and demo data controls (saves: Manager) |

## Stack and workspaces

Bun workspaces (`packageManager`: `bun@1.4.2` in `package.json`): `frontend`, `server`, `packages/core`, `packages/jev`.

- `frontend/`: React 19 + Vite 6 + Tailwind 4 + shadcn/ui (Radix) + react-router 7 + recharts + three.js / React Three Fiber (`SalesChartBuilding`).
- `server/`: Bun HTTP server (`Bun.serve`) serving `/api/*` and `frontend/dist`, backed by Postgres (`SQL` from `bun`), Google Gemini (`server/src/assistant/`, document AI backup), and document extraction (`unpdf`, `mammoth`, `tesseract.js`).
- `packages/core/`: `@mortar/core`, the shared TypeScript package (domain types, demo profiles and access scoping rules, simulation, manager logic, forecasting, booking intake, document decision rules, and CAD DXF parsing). Resolves straight to TypeScript source with no build step.
- `packages/jev/`: `@mortar/jev`, the TypeSafe Jev client (`@typesafe-ai/sdk`), fan-out questions, cache hashing, and local model proxy adapter (`proxyClient.ts`).
- Tooling: ESLint flat config at the root (`eslint.config.mjs`), Prettier (`.prettierrc.json`), husky + lint-staged, Vitest (`frontend`, `packages/core`, `packages/jev`) and `bun test` (`server`).

## Commands

- `bun run verify` before finishing: runs check, typecheck, tests and the floor guard.
- `bun run check` runs lint, format check and house style.
- `bun run format` writes formatting across the repository.
- `bun run dev` starts the Bun server and the Vite dev server together.
- `bun run build` runs `tsc -b` and builds `frontend/dist`.
- `bun run db:reset` resets and seeds demo data through `server/db/cli.ts`.
- `bun run jev:precompute` precomputes cached Jev answers in `packages/jev`.
