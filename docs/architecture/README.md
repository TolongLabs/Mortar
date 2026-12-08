# Architecture

How Mortar is built: the runtime parts, the database schema, the HTTP API, the React app, the testing setup, and deployment. Read the file for a part before you change it.

Contents:

1.  [The system](#the-system)
1.  [The parts](#the-parts)
1.  [Keeping it true](#keeping-it-true)

## The system

Mortar uses a three-tier architecture: a React 19 single-page application in the browser, a Bun HTTP server, and a PostgreSQL database hosted on Neon. One Bun process (`server/src/index.ts`) serves the compiled frontend (`frontend/dist`) and all `/api/*` endpoints, while `@mortar/core` supplies shared pure TypeScript domain types, deterministic simulation, case derivations, forecasting math, and CAD layout parsing to both browser and server.

Mortar AI is the server-side intelligence layer with two engines: Jev (`@mortar/jev`) runs typed probabilistic classifications over messages and cases via the TypeSafe API or a local Anthropic-Messages-compatible proxy, and Gemini (`server/src/assistant/`) powers Ask Mortar AI with five read-only tools over the live snapshot. Upload OCR and AI document reading (`server/src/documents/`) extract events from uploaded PDF, image, and Word files.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/system-overview-dark.svg" />
    <img src="../assets/diagrams/system-overview-light.svg" alt="Mortar system overview. The React single-page app in the browser derives every view with @mortar/core from one snapshot. It reaches the Bun server on Render in Singapore over HTTPS, where a signed HttpOnly session cookie names the profile. The Bun.serve API passes every read through scopeSnapshot, which takes access from confirmed case data, and reads PostgreSQL. The API also sends typed questions to @mortar/jev, which calls TypeSafe Jev with a server key, and passes staff questions to Ask Mortar AI, whose five read-only tools call Google Gemini with simulated data only." width="100%" />
  </picture>
</p>

## The parts

| File                                       | Covers                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| [system.md](system.md)                     | System topology, runtime components, client snapshot architecture, and workspace layout  |
| [data.md](data.md)                         | PostgreSQL tables, indexes, constraints, locks, snapshot cache, and evidence lifecycle   |
| [api.md](api.md)                           | HTTP endpoints, session and booking access rules, payload limits, and SQL error mapping  |
| [frontend.md](frontend.md)                 | React providers, routes, persona guard, snapshot state, theme tokens, tour, and 3D view  |
| [testing.md](testing.md)                   | Workspace test runners, `TEST_DATABASE_URL` integration suite, script tests, floor guard |
| [deploy-ci.md](deploy-ci.md)               | Docker image, Render deployment, GitHub Actions workflows, secrets, and technical risks  |
| [simulation.md](simulation.md)             | Deterministic dataset generator and case summary derivation rules                        |
| [forecast.md](forecast.md)                 | 30-day SPA forecast, Wilson intervals, cohort result, backtesting, and assumptions       |
| [financing-risk.md](financing-risk.md)     | Margin caps, annuity tenure, DSR formula, and risk categories                            |
| [mortar-ai.md](mortar-ai.md)               | Mortar AI engines, Jev fan-out jobs, question rules, and caching ladder                  |
| [security-privacy.md](security-privacy.md) | Secret handling, profile sessions, PDPA controls, and data retention                     |

Product context lives in [`docs/PRODUCT.md`](/docs/PRODUCT.md) and [`docs/PRD.md`](/docs/PRD.md). Visual tokens and rules live in [`docs/DESIGN.md`](/docs/DESIGN.md), and agent invariants live in [`docs/agents/invariants.md`](/docs/agents/invariants.md) and [`docs/agents/notes.md`](/docs/agents/notes.md).

## Keeping it true

- **The code is the source of truth.** When a file here and the code disagree, the code wins, and the file is fixed.
- **A pull request that changes behaviour updates the file that describes it,** in the same pull request.
- **These files describe what the code does.** Unmerged work belongs in its issue, never here.
