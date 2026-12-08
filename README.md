<a id="readme-top"></a>

<br />
<div align="center">
  <img src="docs/assets/hero.jpg" alt="Mortar" width="100%">

  <h3>Mortar</h3>

  <p>
    <b>Know which bookings will really become sales.</b><br />
    One live view of every booking across Sales, Loan Admin and Legal — a Sales
    Chart of every unit, the daily Today queue for the stuck ones, and a cash
    forecast that only counts bookings likely to sign.
  </p>

[![TypeScript][TypeScript-badge]][TypeScript-url] [![React][React-badge]][React-url] [![Vite][Vite-badge]][Vite-url] [![Bun][Bun-badge]][Bun-url] [![Tailwind][Tailwind-badge]][Tailwind-url] [![shadcn/ui][shadcn-badge]][shadcn-url] [![Recharts][Recharts-badge]][Recharts-url] [![three.js][three-badge]][three-url] [![Vitest][Vitest-badge]][Vitest-url] [![MIT][MIT-badge]][LICENSE]

<a href="https://mortar-d18f.onrender.com"><strong>Live Demo »</strong></a> &middot; <a href="https://github.com/NexTechnologies-MY/Mortar/issues/new/choose">Report A Bug</a> &middot; <a href="https://github.com/NexTechnologies-MY/Mortar/issues/new/choose">Request A Feature</a> <br />
</div>

## Table of Contents

<details>
  <summary>Expand</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#screenshots">Screenshots</a></li>
        <li><a href="#how-it-works">How It Works</a></li>
        <li><a href="#features">Features</a></li>
        <li><a href="#architecture">Architecture</a></li>
        <li><a href="#tech-stack">Tech Stack</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#run-jev-locally">Run Jev Locally</a></li>
        <li><a href="#ask-mortar-ai-mortar-ais-gemini-engine">Ask Mortar AI</a></li>
        <li><a href="#test-database">Test Database</a></li>
        <li><a href="#project-structure">Project Structure</a></li>
      </ul>
    </li>
    <li><a href="#everyday-commands">Everyday Commands</a></li>
    <li><a href="#documentation">Documentation</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#team">Team</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

## About The Project

A property project launches, Sales books units in the first month, and the launch is reported as a success. But a meaningful share of those bookings never reaches a signed Sale & Purchase Agreement (SPA): loans are rejected, buyers withdraw, paperwork stalls, or the case sits with a panel banker and quietly dies.

Each booking can hold a unit off the market for six to twelve weeks while it consumes marketing spend, agent commission accruals, and legal panel time. Nobody can say, for a live project, how many booked units are likely to convert — and the developer's cash flow forecast is built on bookings.

**Illustrative only:** 200 launch bookings at RM600k with 20% never converting is RM24M of reported sales that is not real.

Built by **NexTechnologies** for the YEI 3.0 Youth Innovation Sandbox by Kabel (Premium track), tackling the Chin Hin Group property booking conversion challenge. The final pitch to Chin Hin Group is in October 2026.

Read next: [Design Spec](docs/DESIGN.md) · [Problem Statement](docs/source/problem-statement.md) · [Interview](docs/source/interview.md) · [AGENTS](AGENTS.md) · [Product Overview](docs/PRODUCT.md) · [Product Requirements](docs/PRD.md) · [Technical Requirements](docs/TRD.md)

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

### Screenshots

Every shot below is the running app on the seeded demo dataset. The data is simulated; the screens are not mockups.

<table>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/landing.webp" alt="The Mortar landing page" width="100%">
      <br /><strong>Landing</strong>
      <br />The public entry point: booked is not sold, and how the desks fit together.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/today.webp" alt="The Today desk as Sales Admin" width="100%">
      <br /><strong>Today · Sales Admin</strong>
      <br />Nurul Aina's daily desk. Stalled bookings first, each with the next step and Mortar AI's alternative, beside her figures and tasks.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/today-manager.webp" alt="The Today desk as Manager" width="100%">
      <br /><strong>Today · Manager</strong>
      <br />Robert Khoo's desk: the overdue cases nobody has followed up yet, and the busiest desk.
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/sales-chart.webp" alt="The Sales Chart as a 3D showhouse model" width="100%">
      <br /><strong>Sales Chart</strong>
      <br />Every unit of the project in its booking-to-SPA state, as a showhouse scale model or a flat grid, with the closing list one click away.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/team.webp" alt="The Team page of desk loads" width="100%">
      <br /><strong>Team</strong>
      <br />One row per staff profile: who is holding bookings up, how long, and what that wait is worth.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/bookings.webp" alt="The bookings ledger" width="100%">
      <br /><strong>Bookings</strong>
      <br />Loan Admin's desk. Every booking with age, stage, who it is waiting on, and financing risk.
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/case.webp" alt="A single booking case page" width="100%">
      <br /><strong>Case Page</strong>
      <br />Who holds the case and the next step, the illustrated booking journey, then Overview, Messages, History and Tasks.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/proposal.webp" alt="Mortar AI proposing a case update from a banker's message" width="100%">
      <br /><strong>Mortar AI Proposal</strong>
      <br />Mortar AI reads each message and proposes an update in words. Staff confirm, dispute or dismiss.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/legal.webp" alt="The legal queue awaiting SPA execution" width="100%">
      <br /><strong>Legal</strong>
      <br />What sits between an approved loan and a signed SPA, with whom, and for how long.
    </td>
  </tr>
  <tr>
    <td width="33%">
      <img src="docs/assets/screens/forecast.webp" alt="The forecast of SPA signings" width="100%">
      <br /><strong>Forecast</strong>
      <br />Estimated SPAs by booking day 30 with a range, over five reports laid out as documents.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/import.webp" alt="The Add Bookings intake page" width="100%">
      <br /><strong>Add Bookings</strong>
      <br />Upload a booking sheet or type bookings in, review row by row, and send them to the desks.
    </td>
    <td width="33%">
      <img src="docs/assets/screens/settings.webp" alt="The settings and demo data page" width="100%">
      <br /><strong>Settings</strong>
      <br />The project layout and unit numbering, and the demo dataset with its reset.
    </td>
  </tr>
</table>

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

### How It Works

The funnel runs from booking fee to bank disbursement, and each desk holds one part of it:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/booking-journey-dark.svg" />
    <img src="docs/assets/diagrams/booking-journey-light.svg" alt="A booking from deposit to signed SPA, by desk. Sales Admin records the booking once the deposit is paid and hands over to Loan Admin, who files one loan application per bank and chases the documents each bank requests. The bank decides. On approval the Letter Of Offer is issued and the case goes to Legal Admin, who sets the SPA appointment. When the buyer signs, the SPA is signed and the sale is real. The loan agreement and disbursement follow." width="100%" />
  </picture>
</p>

Sales, Credit/Loan Admin and Legal each hold one slice of that funnel and no existing tool shows the whole. Mortar's input is the booking spreadsheet the team already maintains — intake, not migration — and its rules push the daily Today queue instead of waiting for somebody to open a report.

The app is used as four personas, switched from the profile menu in the header and persisted in `localStorage` under `mortar.profile` (with `mortar.persona` still written alongside it). Five named demo profiles sit behind the four personas: two Sales Admins, one Loan Admin, one Legal Admin and one Manager.

| Persona     | Home Route  | Job                                                        |
| ----------- | ----------- | ---------------------------------------------------------- |
| Sales Admin | `/chase`    | Works the Today queue of stuck bookings                    |
| Loan Admin  | `/bookings` | Tracks loan and banker status across bookings              |
| Legal Admin | `/legal`    | Works the queue of unsigned SPAs by how long they have sat |
| Manager     | `/chase`    | Works Decisions For You: the overdue cases, then escalates |

| Route           | Purpose                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `/`             | Public landing page                                                                                                                   |
| `/sign-in`      | Named demo profile picker and signed session cookie, no password                                                                      |
| `/app`          | Redirects to the active persona's home                                                                                                |
| `/chase`        | Today: who to chase today, with rule-based next steps, Mortar AI's alternative, blocker reasons and one-click tasks                   |
| `/team`         | Team: every desk's load side by side, most overdue first, with Open Bookings, Overdue Cases, Stalled Booking Value and Estimated SPAs |
| `/bookings`     | Bookings: unit pipeline, Who Holds Each Booking filter, and case panel quick view; hand-entry Add Booking and closed Excel export     |
| `/bookings/:id` | Case page: who holds the case and the next step, the illustrated booking journey, then Overview, Messages, History and Tasks          |
| `/legal`        | Legal: SPA execution queue with No Appointment Yet and Appointment Set, Not Signed sections, with inline appointment/signing dialogs  |
| `/forecast`     | Forecast: estimated SPAs by booking day 30 with a range, and five reports as a document stack                                         |
| `/sales-chart`  | Sales Chart: every unit by its booking-to-SPA state, as a 3D showhouse model or a grid, with the closing list as a filter             |
| `/import`       | Add Bookings: upload a spreadsheet (the default) or type demo bookings in, with row-by-row review                                     |
| `/faq`          | FAQ                                                                                                                                   |
| `/settings`     | Settings: demo dataset controls, reset, server health, and folded layouts                                                             |

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

### Features

**A booking is never counted as cash at face value.**

Every booking enters the forecast at the historical conversion rate of its current stage — enforced in `@mortar/core`, not in a dashboard label somebody could forget to apply. The consequences are worn openly:

- The forecast can only move toward honesty as evidence arrives; a stalled booking drags the number down instead of inflating it
- Success is one number, readable within a quarter: the percentage of bookings that sign the SPA within 30 days — a cash outcome, not a dashboard
- Every booking is screened within 48 hours; the salvageable get chased and doomed units are released early, rather than blocking bookings upstream with stricter pre-qualification

Every persona gets the same Today; Sales Admin and the Manager land on it, and Loan Admin and Legal Admin on their own queues. The desk colours mark the role and the avatar, never a status, and the top bar carries only a silhouette avatar, so the signed-in profile, its figures and the switcher live in one popover.

The **Sales Chart** draws the whole project the way a sales gallery would: three towers on a landscaped showhouse model, every unit coloured by where its booking stands, from Available to SPA Signed. One filter, Loan Approved, No SPA Appointment, lights the closing list. Clicking a unit raises its booking, and the same units also read as a flat grid.

Each **case page** opens on the decision, not the record. It says who holds the case, what they owe and who acts next, and draws the booking journey as an illustrated road: Booked, Documents, Loan Submitted, Loan Approved, SPA Signed, with You Are Here at the milestone being waited on. Only confirmed evidence checks a milestone. Messages, history and tasks sit one click below, and forms open in a floating panel.

**Mortar AI** reads every buyer, banker and solicitor message and proposes the update in words, never as a percentage, and nothing is recorded until a person confirms it.

Measured, not estimated.

|                               |        |
| ----------------------------- | ------ |
| App pages                     | **13** |
| API routes                    | **22** |
| Personas                      | **4**  |
| Demo profiles                 | **5**  |
| Funnel stages tracked         | **6**  |
| Shared packages               | **2**  |
| Backend services              | **1**  |
| Real buyer records in the app | **0**  |

The shell, routes, and profile menu are built and deployed, and the screens walk the primary flows on seeded bookings. The `@mortar/core` domain rules — stage tracking, risk flags, Today queue, risk-weighted forecast — are in place behind a Bun API reading Postgres.

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

### Architecture

Four staff personas handle case messages from buyers, bankers and lawyers in one web app. A single Bun process serves the frontend and API, while `@mortar/core` keeps the browser and server on the same rules. Mortar AI runs on two engines: the server sends classifications to Jev through TypeSafe and answers staff questions with Google Gemini. Case history lives in Neon PostgreSQL. Render hosts the service after GitHub Actions checks pass.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/system-overview-dark.svg" />
    <img src="docs/assets/diagrams/system-overview-light.svg" alt="Mortar system overview. The React single-page app in the browser derives every view with @mortar/core from one snapshot. It reaches the Bun server on Render in Singapore over HTTPS, where a signed HttpOnly session cookie names the profile. The Bun.serve API passes every read through scopeSnapshot, which takes access from confirmed case data, and reads PostgreSQL. The API also sends typed questions to @mortar/jev, which calls TypeSafe Jev with a server key, and passes staff questions to Ask Mortar AI, whose five read-only tools call Google Gemini with simulated data only." width="100%" />
  </picture>
</p>

| Piece            | Runs                     | Job                                                       |
| ---------------- | ------------------------ | --------------------------------------------------------- |
| `frontend/`      | Built to `frontend/dist` | React 19 + Vite SPA, served by the Bun process            |
| `server/`        | Render                   | `Bun.serve`: static assets, `/api/*`, SQL schema on boot  |
| `packages/core/` | Browser and server       | `@mortar/core`: contract types, domain rules, forecasting |
| `packages/jev/`  | Server only              | `@mortar/jev`: TypeSafe Jev client, questions, fallbacks  |
| `docs/`          | Repo                     | This file, the design spec, sources, agent notes          |

Every push to `main` deploys automatically to Render, in Singapore, once its CI checks pass.

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

### Tech Stack

| Layer    | Choice                                                     |
| -------- | ---------------------------------------------------------- |
| Frontend | React 19, react-router 7, Vite 6, TypeScript               |
| Backend  | Bun HTTP server, `@mortar/core` and `@mortar/jev`          |
| Database | Postgres, schema and seed applied on first boot            |
| Tooling  | Bun 1.3.14 workspaces (`frontend`, `packages/*`, `server`) |
| Styling  | Tailwind CSS 4, shadcn/ui (Radix)                          |
| Charts   | Recharts 3                                                 |
| 3D       | three.js 0.186, React Three Fiber 9, drei 10 (Sales Chart) |
| State    | React Context for persona; case data from `/api`           |
| Tests    | Vitest, Testing Library, jsdom                             |
| Serving  | One Bun process serves `/api/*` and `frontend/dist`        |
| AI       | Mortar AI: Jev (TypeSafe SDK) and Gemini (`assistant/`)    |
| Hosting  | Render web service, Free instance (Singapore)              |

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Getting Started

1. Clone and install: `git clone https://github.com/TolongLabs/Mortar.git && cd Mortar && bun install`.
2. Start Postgres 17, copy `.env.example` to `.env`, and set `DATABASE_URL`.
3. Start the server and frontend: `bun run dev` (frontend `:5173`, API `:8787`).
4. Sign in as **Robert Khoo · Manager** at `/sign-in` and click **Add Demo Data** on `/settings`.
5. Run `bun run verify` before opening a pull request.

See [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) for prerequisites, environment variables, and verification steps.

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Everyday Commands

| Command          | What it does                                             |
| ---------------- | -------------------------------------------------------- |
| `bun run dev`    | Start the Bun server and the Vite dev server together    |
| `bun run verify` | Lint, format check, typecheck, tests and the floor guard |
| `bun run format` | Format every file with Prettier                          |
| `bun run build`  | Build the frontend into `frontend/dist`                  |
| `bun run graph`  | Build the local Graphify code graph in `graphify-out/`   |

Every command, flag and recipe is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Documentation

Start at the [docs map](docs/README.md). It sends each question to the one file that answers it: [architecture](docs/architecture/README.md), [decisions](docs/decisions/README.md), the [glossary](docs/GLOSSARY.md), [operations](docs/operations/README.md) and the [diagrams](docs/assets/diagrams/README.md).

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Contributing

Read [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) before your first pull request: issue first, then a branch, then a pull request with the header. Coding agents start at [`AGENTS.md`](AGENTS.md).

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Team

Built by **NexTechnologies**.

<p align="center">
  <a href="https://github.com/AlaskanTuna"><img src="docs/assets/team/AlaskanTuna.png" width="72" alt="AlaskanTuna"></a>
  <a href="https://github.com/Andersonnn7788"><img src="docs/assets/team/Andersonnn7788.png" width="72" alt="Andersonnn7788"></a>
  <a href="https://github.com/DrxgClanPC"><img src="docs/assets/team/DrxgClanPC.png" width="72" alt="DrxgClanPC"></a>
  <a href="https://github.com/chaosiris"><img src="docs/assets/team/chaosiris.png" width="72" alt="chaosiris"></a>
</p>

<p align="center">
  <a href="https://github.com/AlaskanTuna"><sub>@AlaskanTuna</sub></a>
  &middot;
  <a href="https://github.com/Andersonnn7788"><sub>@Andersonnn7788</sub></a>
  &middot;
  <a href="https://github.com/DrxgClanPC"><sub>@DrxgClanPC</sub></a>
  &middot;
  <a href="https://github.com/chaosiris"><sub>@chaosiris</sub></a>
</p>

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## License

Released under the [MIT License](LICENSE).

<p align="right"><a href="#readme-top">&uarr;</a></p>

---

## Acknowledgments

- The YEI 3.0 Youth Innovation Sandbox by [Kabel](https://kabel.my) and [Chin Hin Group](https://chinhin.com/), for the challenge and the sponsor
- [shadcn/ui](https://ui.shadcn.com/), [Radix UI](https://www.radix-ui.com/), and [Lucide](https://lucide.dev/)
- [TypeSafe](https://docs.typesafe.ai/) and [Google Gemini](https://ai.google.dev/), for Mortar AI's two engines
- Everyone who answered the anonymous practitioner survey behind the leakage ranking

<p align="right"><a href="#readme-top">&uarr;</a></p>

[TypeScript-badge]: https://img.shields.io/badge/TypeScript_Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[React-badge]: https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://react.dev/
[Vite-badge]: https://img.shields.io/badge/Vite_6-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vite.dev/
[Bun-badge]: https://img.shields.io/badge/Bun_1.3.14-000000?style=for-the-badge&logo=bun&logoColor=white
[Bun-url]: https://bun.sh/
[Tailwind-badge]: https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white
[Tailwind-url]: https://tailwindcss.com/
[shadcn-badge]: https://img.shields.io/badge/shadcn%2Fui-000000?style=for-the-badge&logo=shadcnui&logoColor=white
[shadcn-url]: https://ui.shadcn.com/
[Recharts-badge]: https://img.shields.io/badge/Recharts_3-FF6384?style=for-the-badge
[Recharts-url]: https://recharts.org/
[three-badge]: https://img.shields.io/badge/three.js_0.186-000000?style=for-the-badge&logo=threedotjs&logoColor=white
[three-url]: https://threejs.org/
[Vitest-badge]: https://img.shields.io/badge/Vitest_3-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev/
[MIT-badge]: https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge
